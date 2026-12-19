"""Download and unpack the assets pinned by the portable installer."""

from dataclasses import dataclass
import hashlib
import http.client
from pathlib import Path, PureWindowsPath
import re
import shutil
import stat
import sys
import tempfile
import time
from urllib import error, parse, request
from uuid import uuid4
from zipfile import ZipFile


MIB = 1024 ** 2


def sha256(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def safe_path(root, relative):
    """Reject symlinks and Windows junctions at any level below root."""
    parts = relative.split("/")
    for part in parts:
        if (
            not part
            or part in {".", ".."}
            or part.endswith((".", " "))
            or re.search(r'[<>:"\\|?*\x00-\x1f]', part)
            or PureWindowsPath(part).is_reserved()
        ):
            raise ValueError(f"Unsafe path {relative!r}")
    path = root
    for part in parts:
        path = path / part
        try:
            info = path.lstat()
        except FileNotFoundError:
            continue
        if stat.S_ISLNK(info.st_mode) or (
            getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
        ):
            raise ValueError(f"Symbolic links or reparse points are unsupported at {relative}")
    return path


def https_source(url):
    target = parse.urlsplit(url)
    host = target.hostname or ""
    allowed = (
        host in {
            "huggingface.co",
            "github.com",
            "files.pythonhosted.org",
            "download.pytorch.org",
            "download-r2.pytorch.org",
        }
        or host.endswith((".hf.co", ".huggingface.co", ".githubusercontent.com"))
    )
    if target.scheme != "https" or not allowed or target.username is not None or target.port not in (None, 443):
        raise ValueError("Download redirected outside the official HTTPS artifact hosts")


class ArtifactRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        https_source(newurl)
        return super().redirect_request(req, fp, code, msg, headers, newurl)


WEB = request.build_opener(ArtifactRedirect())


@dataclass(frozen=True)
class Asset:
    relative: str
    url: str
    sha: str
    size: int | None
    limit: int

    @classmethod
    def from_spec(cls, relative, url, spec):
        https_source(url)
        sha = spec["sha256"]
        size = spec.get("bytes")
        limit = size if size is not None else spec["max_bytes"]
        if not re.fullmatch("[a-f0-9]{64}", sha) or not 0 < limit:
            raise ValueError(f"Invalid checksum or size for {relative}")
        return cls(relative, url, sha, size, limit)

    def verified(self, path):
        if not path.is_file():
            return False
        size = path.stat().st_size
        return (
            0 < size <= self.limit
            and (self.size is None or self.size == size)
            and sha256(path) == self.sha
        )


def receive(asset, partial, offset, open_url):
    headers = {"User-Agent": "local-ai-workbench-setup/1", "Accept-Encoding": "identity"}
    if offset:
        headers["Range"] = f"bytes={offset}-"
    req = request.Request(asset.url, headers=headers)
    with open_url(req, timeout=60) as response:
        if response.headers.get("Content-Encoding", "identity") != "identity":
            raise ValueError("The server returned an encoded response")
        if response.status == 206:
            value = response.headers.get("Content-Range", "")
            match = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+)", value)
            if not match:
                raise ValueError("The server returned an invalid Content-Range")
            start, end, total = map(int, match.groups())
            if not (start == offset <= end < total <= asset.limit):
                raise ValueError("The server returned an unexpected byte range")
            expected = end + 1
        elif response.status == 200:
            length = response.headers.get("Content-Length")
            total = int(length) if length is not None else asset.size
            offset = 0
            expected = total
        else:
            raise ValueError(f"Unexpected HTTP status {response.status}")
        if total is not None and (
            not 0 < total <= asset.limit or (asset.size is not None and asset.size != total)
        ):
            raise ValueError("The server returned a size different from the manifest")

        limit = expected if expected is not None else asset.limit
        next_report = (offset // (128 * MIB) + 1) * 128 * MIB
        with partial.open("ab" if offset else "wb") as file:
            while block := response.read(MIB):
                offset += len(block)
                if offset > limit:
                    raise ValueError("Download exceeded the expected size")
                file.write(block)
                if offset >= next_report:
                    print(f"  {asset.relative} {offset // MIB:,} MiB", flush=True)
                    next_report += 128 * MIB
        if expected is not None and offset != expected:
            raise OSError("The connection closed before the expected bytes arrived")
        return total is None or offset == total


def fetch(asset, work, *, open_url=WEB.open, pause=time.sleep):
    path = safe_path(work, asset.relative)
    if asset.verified(path):
        print(f"Verified {asset.relative}", flush=True)
        return path
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = safe_path(work, f"{asset.relative}.part")
    if partial.is_file() and partial.stat().st_size >= asset.limit:
        if asset.verified(partial):
            partial.replace(path)
            return path
        partial.unlink()
    print(f"Fetching {asset.relative}", flush=True)
    for attempt in range(4):
        try:
            complete = False
            while not complete:
                offset = partial.stat().st_size if partial.is_file() else 0
                complete = receive(asset, partial, offset, open_url)
            if not asset.verified(partial):
                partial.unlink()
                raise ValueError("SHA-256 validation failed. Retrying from the start.")
            partial.replace(path)
            return path
        except error.HTTPError as exc:
            if exc.code == 416 and partial.is_file():
                if asset.verified(partial):
                    partial.replace(path)
                    return path
                partial.unlink()
            elif exc.code in {400, 401, 403, 404, 410}:
                raise OSError(f"{asset.relative} is unavailable from the publisher (HTTP {exc.code})") from exc
            failure = f"HTTP {exc.code}"
        except (OSError, ValueError, http.client.HTTPException) as exc:
            failure = str(exc)
        if attempt == 3:
            raise OSError(f"Could not download {asset.relative}. {failure} Rerun Setup to resume.")
        print(f"  Attempt {attempt + 1} stopped. {failure}", file=sys.stderr, flush=True)
        pause(2 ** (attempt + 1))


def archive_files(archive, destination, expanded_limit):
    """The pinned Windows llama.cpp releases are flat archives of ordinary files."""
    members = archive.infolist()
    if len(members) > 250 or sum(info.file_size for info in members) > expanded_limit:
        raise ValueError("The llama.cpp archive exceeds its extraction limits")
    files = {}
    for info in members:
        name = info.filename
        mode = info.external_attr >> 16
        kind = stat.S_IFMT(mode)
        if (
            "/" in name or info.orig_filename != name or info.is_dir()
            or kind not in (0, stat.S_IFREG)
            or info.flag_bits & 1
            or name.casefold() in files
        ):
            raise ValueError(f"Unsafe archive entry {name!r}")
        files[name.casefold()] = (info, safe_path(destination, name))
    if "llama-server.exe" not in files:
        raise ValueError("The llama.cpp archive is missing llama-server.exe")
    return files


def verify_runner(archive, destination, expanded_limit):
    if not destination.is_dir():
        return False
    with ZipFile(archive) as zip_file:
        files = archive_files(zip_file, destination, expanded_limit)
        for info, path in files.values():
            if not path.is_file() or path.stat().st_size != info.file_size:
                return False
            with zip_file.open(info) as expected:
                if hashlib.file_digest(expected, "sha256").hexdigest() != sha256(path):
                    return False
        return not any(
            path.name.casefold() not in files and path.suffix.casefold() in {".dll", ".exe"}
            for path in destination.iterdir()
        )


def install_runner(archive, work, relative, expanded_limit):
    destination = safe_path(work, relative)
    if verify_runner(archive, destination, expanded_limit):
        print(f"Verified {relative}/llama-server.exe", flush=True)
        return
    with tempfile.TemporaryDirectory(prefix=".llama-stage-", dir=work) as temp:
        staging = Path(temp) / "runner"
        staging.mkdir()
        with ZipFile(archive) as zip_file:
            files = archive_files(zip_file, staging, expanded_limit)
            for info, path in files.values():
                with zip_file.open(info) as source, path.open("xb") as output:
                    shutil.copyfileobj(source, output, length=MIB)
        backup = None
        if destination.exists():
            backup = safe_path(work, f"setup-backup/{relative}-{uuid4().hex[:12]}")
            backup.parent.mkdir(exist_ok=True)
            destination.rename(backup)
        try:
            staging.rename(destination)
        except OSError:
            if backup:
                backup.rename(destination)
            raise
        if backup:
            print(f"Previous runner saved to {backup.relative_to(work)}", flush=True)
    print(f"Installed {relative}/llama-server.exe", flush=True)
