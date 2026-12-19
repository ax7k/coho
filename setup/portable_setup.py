"""Install or verify the local AI workbench on Windows x64."""

import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import sysconfig
import tempfile
from urllib.parse import quote, urlsplit
from zipfile import BadZipFile

from asset_io import Asset, MIB, fetch, install_runner, safe_path, verify_runner


SETUP = Path(__file__).resolve().parent
OUTPUTS = SETUP.parent
WORK = OUTPUTS / "work"
REQUIREMENTS = OUTPUTS / "runtime/requirements-win-py312.txt"
TORCH_PACKAGES = {"torch", "torchaudio", "torchvision"}
CORE_MODELS = ("nano",)
MARKER_NAME = ".local-ai-workbench"
MARKER_TEXT = "local-ai-workbench portable setup 1\n"
CHECK_ENV = (
    "import importlib.metadata as m, json, sys, sysconfig; "
    "print(json.dumps({'prefix':sys.prefix, 'version':list(sys.version_info[:2]), "
    "'platform':sysconfig.get_platform(), "
    "'packages':{d.metadata['Name']:d.version for d in m.distributions() "
    "if d.metadata['Name'] and d.version}}))"
)
PROBE_ENV = (
    "import PIL, defusedxml, librosa, numpy, pypdfium2, soundfile, torch, torchaudio, torchvision; "
    "from transformers import AutoProcessor, AutoModelForSpeechSeq2Seq, AutoModelForImageTextToText; "
    "print('PyTorch', torch.__version__); "
    "print('CUDA device: ' + torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'PyTorch device: CPU')"
)


def read_manifest():
    manifest = json.loads((SETUP / "assets.json").read_text(encoding="utf-8"))
    if (manifest["format"], manifest["python"], manifest["platform"]) != (1, "3.12", "win_amd64"):
        raise ValueError("The setup manifest is for a different platform or version")
    return manifest


def model_assets(manifest, names):
    for name in names:
        info = manifest["models"][name]
        origin = f"https://huggingface.co/{info['repo']}/resolve/{info['revision']}/"
        for file, spec in info["files"].items():
            yield Asset.from_spec(f"models/{name}/{file}", origin + quote(file), spec)


def check_work(work, manifest):
    """Accept a new install or a recognized original project layout."""
    mark = safe_path(work, MARKER_NAME)
    if mark.is_dir():
        return
    if mark.is_file() and mark.stat().st_size == len(MARKER_TEXT):
        if mark.read_text(encoding="utf-8") == MARKER_TEXT:
            return
    if not work.exists() or (work.is_dir() and not any(work.iterdir())):
        return
    legacy_weights = [
        asset for asset in model_assets(manifest, CORE_MODELS)
        if asset.relative.endswith((".gguf", ".safetensors"))
    ]
    legacy_env = safe_path(work, "env/pyvenv.cfg").is_file()
    legacy_runner = any(safe_path(work, filename).is_file() for filename in ("llama.zip", "llama-cuda.zip"))
    if legacy_env and legacy_runner and all(
        (path := safe_path(work, asset.relative)).is_file() and path.stat().st_size == asset.size
        for asset in legacy_weights
    ):
        return
    raise ValueError(
        "A different work folder already exists. Move the app folder into a dedicated parent directory."
    )


def archive_asset(spec):
    filename = urlsplit(spec["url"]).path.rsplit("/", 1)[-1]
    return Asset.from_spec(f"setup-cache/{filename}", spec["url"], spec)


def archive_path(work, spec):
    asset = archive_asset(spec)
    candidates = [asset.relative]
    if "legacy_cache" in spec:
        candidates.append(spec["legacy_cache"])
    for filename in candidates:
        path = safe_path(work, filename)
        if asset.verified(path):
            return path
    return None


def python_path(work):
    return safe_path(work, "env/Scripts/python.exe")


def python_command(executable, *args):
    return [str(executable), "-I", "-B", "-X", "utf8", *args]


def normalize(package):
    return re.sub(r"[-_.]+", "-", package).lower()


def installed_packages(work):
    executable = python_path(work)
    if not executable.is_file():
        return None
    result = subprocess.run(
        python_command(executable, "-c", CHECK_ENV),
        check=True, capture_output=True, text=True, encoding="utf-8", timeout=30,
    )
    info = json.loads(result.stdout)
    if (
        Path(info["prefix"]).resolve() != (work / "env").resolve()
        or info["version"] != [3, 12]
        or info["platform"] != "win-amd64"
    ):
        raise ValueError("work/env is not an isolated x64 Python 3.12 environment")
    return {normalize(name): version for name, version in info["packages"].items()}


def select_backend(requested, work, installed):
    cuda_runner = safe_path(work, "llama-cuda/llama-server.exe").is_file()
    cuda_pytorch = (installed or {}).get("torch", "").endswith("+cu128")
    if requested == "auto":
        return "cuda" if cuda_runner or cuda_pytorch else "cpu"
    if requested == "cpu" and cuda_runner:
        raise ValueError("This copy already has a CUDA runner. Use --backend cuda or a fresh work folder.")
    return requested


def requirements(path, backend):
    pins = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.partition("#")[0].strip()
        if not line:
            continue
        if not re.fullmatch(r"[A-Za-z0-9_.-]+==[A-Za-z0-9.+-]+", line):
            raise ValueError(f"Expected a fixed package version in {path.name}")
        name, version = line.split("==", 1)
        name = normalize(name)
        if name in pins:
            raise ValueError(f"Duplicate dependency pin for {name}")
        if name in TORCH_PACKAGES:
            if not version.endswith("+cu128"):
                raise ValueError(f"Expected a CUDA 12.8 version pin for {name}")
            if backend == "cpu":
                version = version.removesuffix("+cu128") + "+cpu"
        pins[name] = version
    if not TORCH_PACKAGES.issubset(pins):
        raise ValueError("The requirements file is missing PyTorch family pins")
    return pins


def wheel_assets(pins, backend):
    lock = json.loads((SETUP / "wheels-win-py312.json").read_text(encoding="utf-8"))
    specs = {**lock["common"], **lock[backend]}
    if lock["format"] != 1 or {name: spec["version"] for name, spec in specs.items()} != pins:
        raise ValueError("The wheel manifest and runtime requirement pins differ")
    return {
        name: Asset.from_spec(f"setup-cache/wheels/{spec['filename']}", spec["url"], spec)
        for name, spec in specs.items()
    }


def missing_packages(pins, installed):
    return {name: pin for name, pin in pins.items() if (installed or {}).get(name) != pin}


def pip_env(cache=None):
    env = {name: value for name, value in os.environ.items() if not name.upper().startswith("PIP_")}
    env["PIP_CONFIG_FILE"] = os.devnull
    if cache:
        env.update(TEMP=str(cache), TMP=str(cache), TMPDIR=str(cache))
    return env


def pip(executable, *args, cache=None, **options):
    return subprocess.run(
        python_command(executable, "-m", "pip", "--no-cache-dir", "--disable-pip-version-check", *args),
        env=pip_env(cache), **options,
    )


def install_environment(work, pins, installed, backend):
    env_dir = safe_path(work, "env")
    cache = safe_path(work, "setup-cache")
    cache.mkdir(parents=True, exist_ok=True)
    executable = python_path(work)
    if installed is None:
        command = python_command(sys._base_executable, "-m", "venv", "--without-pip", str(env_dir))
        subprocess.run(command, check=True)
        installed = installed_packages(work)
        if installed is None:
            raise OSError("Python did not create work/env/Scripts/python.exe")
        print("Created work/env", flush=True)
    if "pip" not in installed:
        subprocess.run(
            python_command(executable, "-m", "ensurepip", "--default-pip"),
            env=pip_env(cache), check=True,
        )
    pending = missing_packages(pins, installed)
    wheels = wheel_assets(pins, backend)
    if pending:
        print(f"Preparing {len(pending)} checksum-pinned wheels from PyPI and PyTorch", flush=True)
        paths = [fetch(wheels[name], work) for name in pending]
        pip(
            executable, "install", "--require-virtualenv", "--no-input", "--no-deps", "--no-index",
            "--only-binary=:all:", *(path.name for path in paths),
            cwd=paths[0].parent, cache=cache, check=True,
        )
    remainder = missing_packages(pins, installed_packages(work))
    if remainder:
        raise ValueError("Dependency versions still differ from the lock. Rerun Setup.")
    pip(executable, "check", check=True, timeout=40)


@contextmanager
def setup_lock(work):
    import msvcrt

    work.mkdir(exist_ok=True)
    marker = safe_path(work, MARKER_NAME)
    if not marker.exists():
        marker.mkdir(exist_ok=True)
    path = safe_path(work, ".setup.lock")
    with path.open("a+b") as lock_file:
        lock_file.seek(0)
        try:
            # Windows permits a byte range lock past EOF, so no stale state is left on interruption.
            msvcrt.locking(lock_file.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError as exc:
            raise OSError("Another Setup is running in this folder. Wait for it to finish.") from exc
        try:
            yield
        finally:
            lock_file.seek(0)
            msvcrt.locking(lock_file.fileno(), msvcrt.LK_UNLCK, 1)


def selected_models(no_vision):
    return CORE_MODELS


def describe_plan(work, manifest, backend, no_vision, installed):
    assets = list(model_assets(manifest, selected_models(no_vision)))
    pins = requirements(REQUIREMENTS, backend)
    wheel_assets(pins, backend)
    missing_bytes = sum(
        asset.limit for asset in assets if not safe_path(work, asset.relative).is_file()
    )
    print(f"Project folder  {OUTPUTS.name}")
    print(f"Install location  .\\{work.name}")
    print(f"Backend  {backend}")
    print(f"Model files  {len(assets)} pinned, {missing_bytes / 10 ** 9:.2f} GB absent")
    print(f"Python  3.12 x64, {len(missing_packages(pins, installed))} wheel pins absent or different")
    print("Setup contacts Hugging Face, GitHub, PyPI, and the official PyTorch wheel index as needed.")


def setup(work, manifest, args):
    installed = installed_packages(work)
    backend = select_backend(args.backend, work, installed)
    describe_plan(work, manifest, backend, args.no_vision, installed)
    if len(str(work / 'env/Lib/site-packages')) + 120 >= 260 and not installed:
        print(r'This path may exceed the Windows limit for PyTorch. A short folder such as C:\LocalAI is recommended.')
    if args.dry_run:
        print("Dry run complete. No downloads or writes.")
        return 0
    assets = list(model_assets(manifest, selected_models(args.no_vision)))
    pins = requirements(REQUIREMENTS, backend)
    spec = manifest["llama"][backend]
    with setup_lock(work):
        installed = installed_packages(work)
        backend_under_lock = select_backend(args.backend, work, installed)
        if backend_under_lock != backend:
            raise ValueError("The installed backend changed during preflight. Rerun Setup.")
        install_environment(work, pins, installed, backend)
        for asset in assets:
            fetch(asset, work)
    print("Setup complete. Run Doctor.cmd --probe, then run Start here.cmd from the app folder.")
    return 0


def doctor_runner(work, manifest, backend):
    allowed = [backend] if backend == "cuda" else ["cpu", "vulkan"]
    for choice in allowed:
        spec = manifest["llama"][choice]
        target = safe_path(work, spec["target"])
        archive = archive_path(work, spec)
        if archive and verify_runner(archive, target, spec["expanded_max_bytes"]):
            return choice, target / "llama-server.exe"
    return None, None


def probe(work, runner, backend):
    with tempfile.TemporaryDirectory(prefix="local-ai-doctor-") as temp:
        env = dict(
            os.environ, HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
            HF_HOME=temp, TORCH_HOME=temp, NUMBA_CACHE_DIR=temp, XDG_CACHE_HOME=temp,
        )
        output = subprocess.run(
            python_command(python_path(work), "-c", PROBE_ENV),
            env=env, timeout=120, capture_output=True, text=True, encoding="utf-8",
            errors="replace",
        )
        if output.returncode:
            print(output.stderr.strip() or "Runtime imports failed.", file=sys.stderr)
            return False
        print(output.stdout.strip())
        if backend == "cuda" and "CUDA device:" not in output.stdout:
            print("CUDA is unavailable to PyTorch. Check the NVIDIA driver and GPU.")
            return False
        return True


def doctor(work, manifest, args):
    print("Local workbench doctor. Checking installed files offline.", flush=True)
    installed = installed_packages(work)
    backend = select_backend(args.backend, work, installed)
    pins = requirements(REQUIREMENTS, backend)
    wheel_assets(pins, backend)
    missing = missing_packages(pins, installed)
    if installed is None:
        print("Missing work/env. Run Setup.cmd.")
    elif "pip" not in installed:
        print("pip is missing from work/env. Run Setup.cmd.")
    elif missing:
        for name, version in missing.items():
            found = installed.get(name, "missing")
            print(f"Dependency {name} expected {version}, found {found}.")
    else:
        print(f"Verified isolated Python 3.12 x64 environment and {len(pins)} version pins ({backend}).")
    ok = not missing and installed is not None and "pip" in installed
    if installed is not None and "pip" in installed:
        ok = pip(python_path(work), "check", timeout=40).returncode == 0 and ok

    for name in CORE_MODELS:
        bad = []
        print(f"Hashing {name} files", flush=True)
        for asset in model_assets(manifest, (name,)):
            if not asset.verified(safe_path(work, asset.relative)):
                bad.append(asset.relative)
        if bad:
            print("Missing or altered: " + ", ".join(bad))
            ok = False
        else:
            print(f"Verified {name} model data.")
    if args.probe and ok:
        ok = probe(work, None, backend)
    print("Doctor passed." if ok else "Doctor found setup issues. See README.md for repair steps.")
    return 0 if ok else 1


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    for method, help_text in (("setup", "install or repair"), ("doctor", "verify installed assets offline")):
        item = commands.add_parser(method, help=help_text)
        item.add_argument(
            "--backend", choices=("auto", "cpu", "cuda"), default="auto",
            help="auto uses CPU on a clean installation and preserves an existing CUDA installation",
        )
    commands.choices["setup"].add_argument("--no-vision", action="store_true", help="skip the optional image model")
    commands.choices["setup"].add_argument("--dry-run", action="store_true", help="print the plan without writes or downloads")
    commands.choices["doctor"].add_argument("--require-vision", action="store_true", help="require the optional image model")
    commands.choices["doctor"].add_argument("--probe", action="store_true", help="also exercise runtime imports and llama.cpp")
    args = parser.parse_args()
    try:
        if sys.version_info[:2] != (3, 12) or sysconfig.get_platform() != "win-amd64":
            raise ValueError("Use the 64-bit Windows build of Python 3.12.")
        if OUTPUTS.name.casefold() == "work":
            raise ValueError("Rename the app folder so it can have a separate sibling work folder.")
        work = safe_path(OUTPUTS, "work")
        manifest = read_manifest()
        check_work(work, manifest)
        if args.command == "setup":
            return setup(work, manifest, args)
        return doctor(work, manifest, args)
    except subprocess.CalledProcessError as exc:
        print(f"Setup check failed (exit {exc.returncode}). Review the previous output or see README.md.", file=sys.stderr)
    except subprocess.TimeoutExpired:
        print("A setup check timed out. Rerun the command and see README.md if it persists.", file=sys.stderr)
    except (OSError, ValueError, KeyError, BadZipFile) as exc:
        print(f"Setup check failed. {exc}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())

