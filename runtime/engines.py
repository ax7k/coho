"""Local model adapters. Model weights and library caches live outside the release trees."""
import atexit
import io
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import threading
import time
from urllib import request, error
import wave

ROOT = Path(__file__).resolve().parents[1]
WORK = ROOT / "work"
NANO = WORK / "models/nano"
AYA = WORK / "models/aya/tiny-aya-global-q4_k_m.gguf"
LLAMA = WORK / "llama/llama-server.exe"
CUDA_LLAMA = WORK / "llama-cuda/llama-server.exe"
TORCH_LIB = WORK / "env/Lib/site-packages/torch/lib"
os.environ.update(HF_HUB_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1",
                  HF_HOME=str(WORK / "hf"), NUMBA_CACHE_DIR=str(WORK / "numba"),
                  TOKENIZERS_PARALLELISM="false", TRANSFORMERS_VERBOSITY="error")
LOCAL = request.build_opener(request.ProxyHandler({}))


class Aya:
    name = "Tiny Aya Global"
    device = "Local"
    def __init__(self):
        self.lock = threading.Lock()
        self.proc = None
        self.key = secrets.token_hex(32)
        atexit.register(self.close)

    def available(self):
        return (LLAMA.is_file() or CUDA_LLAMA.is_file()) and AYA.is_file()

    def close(self):
        proc, self.proc = self.proc, None
        if proc and proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()

    def _call(self, path, data=None, timeout=90):
        req = request.Request(self.url+path, data=json.dumps(data).encode() if data else None,
                              headers={"Content-Type":"application/json","Authorization":"Bearer "+self.key})
        with LOCAL.open(req, timeout=timeout) as resp:
            return json.load(resp)

    def _load(self):
        if self.proc and self.proc.poll() is None:
            return
        if not self.available():
            raise RuntimeError("Tiny Aya files are missing. Run Setup first.")
        flags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        binary = CUDA_LLAMA if CUDA_LLAMA.is_file() else LLAMA
        env = dict(os.environ,PATH=str(TORCH_LIB)+os.pathsep+os.environ.get("PATH",""))
        devices = subprocess.run([str(binary),"--list-devices"], capture_output=True,
                                 text=True, timeout=30, creationflags=flags,env=env)
        matches = re.findall(r"((?:Vulkan|CUDA)\d+): ([^\r\n]+)", devices.stdout + devices.stderr)
        choices = [k for k,v in matches if "NVIDIA" in v] or [k for k,v in matches[:1]]
        for dev in choices + ["none"]:
            with socket.socket() as s:
                s.bind(("127.0.0.1",0))
                port = s.getsockname()[1]
            self.url = "http://127.0.0.1:"+str(port)
            # One request at a time. Do not persist prompts or expose the inference UI.
            args = [str(binary),"-m",str(AYA),"--host","127.0.0.1","--port",str(port),
                    "--api-key",self.key,"--offline","--no-webui","--no-slots","--no-cache-prompt",
                    "--cache-ram","0","--parallel","1","--ctx-size","4096","--jinja",
                    "--device",dev,"-ngl","0" if dev=="none" else "99","--threads","6"]
            self.proc = subprocess.Popen(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                         stderr=subprocess.DEVNULL, creationflags=flags,env=env)
            deadline = time.monotonic()+100
            while self.proc.poll() is None and time.monotonic() < deadline:
                try:
                    if self._call("/health", timeout=2).get("status")=="ok":
                        self.device = "CPU" if dev=="none" else ("CUDA" if "CUDA" in dev else "Vulkan GPU")
                        return
                except (error.URLError, OSError):
                    time.sleep(.15)
            self.close()
        raise RuntimeError("Unable to load Tiny Aya. Check local memory and installation.")

    def generate(self, prompt, max_tokens=400, *, schema=None):
        with self.lock:
            self._load()
            payload = dict(messages=[{"role":"user","content":prompt}], temperature=0,
                           max_tokens=max_tokens, seed=42, stream=False, cache_prompt=False)
            if schema:
                payload["response_format"] = {"type":"json_schema","json_schema":{"name":"answer","schema":schema}}
            data = self._call("/v1/chat/completions", payload)
            choice = data["choices"][0]
            if choice.get("finish_reason")=="length":
                raise RuntimeError("Incomplete model output")
            return choice["message"]["content"].strip()


def read_wave(blob):
    """Reject invalid or oversized audio before allocating model tensors."""
    try:
        with wave.open(io.BytesIO(blob),"rb") as wav:
            if (wav.getnchannels(),wav.getsampwidth(),wav.getframerate()) != (1,2,16000):
                raise ValueError("Send mono 16 kHz 16-bit PCM audio.")
            n = wav.getnframes()
            if not 1600 <= n <= 180*16000:
                raise ValueError("Choose a clip between 0.1 seconds and 3 minutes.")
            frames = wav.readframes(n)
            if len(frames)!=2*n:
                raise ValueError("Audio data is incomplete.")
            return frames
    except (wave.Error,EOFError,OSError) as exc:
        raise ValueError("This audio is not a readable WAV.") from exc


class Nano:
    name = "Transcribe 2 Nano"
    device = "Local"
    def __init__(self):
        self.model = None
        self.lock = threading.Lock()

    def available(self):
        return (NANO/"model.safetensors").is_file()

    def _load(self):
        if self.model is not None:
            return
        import torch
        from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor
        torch.set_num_threads(min(6,os.cpu_count() or 1))
        gpu = torch.cuda.is_available()
        self.device = "CUDA" if gpu else "CPU"
        dtype = torch.bfloat16 if gpu and torch.cuda.is_bf16_supported() else torch.float32
        self.processor = AutoProcessor.from_pretrained(str(NANO),local_files_only=True)
        self.model = AutoModelForSpeechSeq2Seq.from_pretrained(
            str(NANO),dtype=dtype,local_files_only=True
        ).to(self.device.lower()).eval()

    def transcribe(self, blob, language=None):
        frames = read_wave(blob)
        if language not in (None,"ar","de","el","en","es","fr","it","ja","ko","nl","pl","pt","vi","zh"):
            raise ValueError("Unsupported language.")
        with self.lock:
            self._load()
            import torch
            import numpy as np
            audio = np.frombuffer(frames, dtype="<i2").astype(np.float32)/32768
            duration = len(audio)/16000
            if np.max(np.abs(audio))<.0003:
                raise ValueError("This clip is silent. Choose a recording with speech.")
            p,m = self.processor,self.model
            with torch.inference_mode():
                inputs = p.apply_transcription_request(audio,language=language).to(m.device,dtype=m.dtype)
                out = m.generate(**inputs,return_alignment_logits=True)
                texts = p.decode(out.sequences,skip_special_tokens=True)
                timed = p.align_word_timestamps(texts,out.alignment_logits,inputs["attention_mask"],
                                                 language=language,audio_chunk_index=inputs["audio_chunk_index"])[0]
                text = p.decode(out.sequences,skip_special_tokens=True,audio_chunk_index=inputs["audio_chunk_index"])[0]
            words = []
            for chunk in timed["chunks"]:
                a,b = chunk["timestamp"]
                if a is not None and b is not None and min(b,duration)>max(0,a):
                    words.append(dict(word=chunk["text"], start=max(0,float(a)),end=min(duration,float(b))))
            if not words:
                raise ValueError("No timed speech found. Try a clearer clip.")
            return dict(text=text,words=words,language=language or "auto",seconds=duration,
                        unaligned=timed.get("unaligned_words",[]),model=self.name,device=self.device)
