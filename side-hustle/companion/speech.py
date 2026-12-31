"""Optional, offline multilingual speech recognition from a local Whisper model.
No automatic model downloads, network calls, transcript logging or disk audio files.
The model directory is configured on the device, never supplied by the browser.
"""
import base64
import binascii
import importlib.util
import io
import os
import threading
from pathlib import Path

MAX_AUDIO = 2_000_000
MAX_SECONDS = 30
SAMPLE_RATE = 16000
_model = None
_model_lock = threading.Lock()


def speech_available():
    local = os.environ.get("MYAI_WHISPER_MODEL", "")
    return bool(local and all((Path(local)/name).is_file() for name in ("config.json","model.bin","tokenizer.json")) and importlib.util.find_spec("faster_whisper"))


def _load_model():
    global _model
    if not speech_available():
        raise ValueError("Local multilingual speech is not configured. Install faster-whisper and set MYAI_WHISPER_MODEL to a downloaded multilingual model directory.")
    with _model_lock:
        if _model is None:
            from faster_whisper import WhisperModel
            device = os.environ.get("MYAI_WHISPER_DEVICE", "cpu").lower()
            if device not in {"cpu", "cuda"}:
                raise ValueError("Whisper device must be cpu or cuda.")
            candidate = WhisperModel(os.environ["MYAI_WHISPER_MODEL"], device=device, compute_type="int8" if device == "cpu" else "int8_float16", cpu_threads=max(1,min(4,os.cpu_count() or 1)), local_files_only=True)
            if not candidate.model.is_multilingual:
                raise ValueError("Choose a multilingual Whisper model, not an English-only model.")
            _model = candidate
        return _model


def _audio_bytes(data):
    raw = data.get("audio")
    if not isinstance(raw, str) or not raw or len(raw) > ((MAX_AUDIO + 2) // 3) * 4:
        raise ValueError("Record up to 30 seconds of microphone audio.")
    try:
        audio = base64.b64decode(raw, validate=True)
    except (ValueError, binascii.Error):
        raise ValueError("Invalid audio encoding.") from None
    if not audio or len(audio) > MAX_AUDIO:
        raise ValueError("Audio must be nonempty and at most 2 MB.")
    mime = data.get("mime")
    if not isinstance(mime, str) or mime.split(";")[0] not in {"audio/webm", "audio/ogg", "audio/mp4", "audio/wav"}:
        raise ValueError("Unsupported microphone audio format.")
    return audio


def _decode(audio, mime):
    import av
    import numpy as np
    pieces = []
    count = 0
    resampler = av.AudioResampler(format="fltp", layout="mono", rate=SAMPLE_RATE)
    try:
        formats={"audio/webm":"matroska", "audio/ogg":"ogg", "audio/mp4":"mov", "audio/wav":"wav"}
        with av.open(io.BytesIO(audio), mode="r", format=formats[mime.split(";")[0]], options={"probesize":"1000000", "analyzeduration":"1000000"}) as container:
            for frame in container.decode(audio=0):
                for resampled in resampler.resample(frame):
                    count += resampled.samples
                    if count > (MAX_SECONDS + 1) * SAMPLE_RATE:
                        raise ValueError("Microphone recording exceeded 30 seconds.")
                    pieces.append(resampled.to_ndarray().reshape(-1))
    except (av.error.FFmpegError, IndexError):
        raise ValueError("Could not decode microphone audio.") from None
    if not pieces or count < SAMPLE_RATE // 4:
        raise ValueError("No speech audio detected.")
    return np.concatenate(pieces)


def transcribe(data):
    encoded = _audio_bytes(data)
    model = _load_model()
    samples = _decode(encoded, data["mime"])
    # No language= parameter: let the multilingual model identify the language.
    # transcribe (not translate) preserves the original spoken language.
    segments, info = model.transcribe(samples, task="transcribe", beam_size=3, vad_filter=True)
    transcript = " ".join(segment.text.strip() for segment in segments if segment.text.strip())[:20000].strip()
    if not transcript:
        raise ValueError("No speech detected.")
    return {"text": transcript, "language": str(info.language), "engine": "local-whisper"}

# Optional offline playback, configured explicitly by the device owner.
_piper_voices = {}
_piper_lock = threading.Lock()


def playback_languages():
    if not (importlib.util.find_spec("piper_tts") or importlib.util.find_spec("piper")):
        return []
    result = []
    for language in ("hi", "en"):
        model = os.environ.get("MYAI_PIPER_MODEL_" + language.upper(), "")
        if model and Path(model).is_file() and Path(model + ".json").is_file() and model.endswith(".onnx"):
            result.append(language)
    return result


def synthesize(data):
    import wave
    text = data.get("text")
    language = data.get("language")
    if not isinstance(text, str) or not text.strip() or len(text) > 400:
        raise ValueError("Playback text must be 1–400 characters.")
    if language not in playback_languages():
        raise ValueError("Local playback voice not configured for this language.")
    with _piper_lock:
        if language not in _piper_voices:
            try:
                from piper_tts import PiperVoice
            except ImportError:
                from piper import PiperVoice
            _piper_voices[language] = PiperVoice.load(os.environ["MYAI_PIPER_MODEL_" + language.upper()], use_cuda=False)
        buffer = io.BytesIO()
        with wave.open(buffer,"wb") as audio:
            _piper_voices[language].synthesize_wav(text.strip(), audio)
        raw = buffer.getvalue()
    if len(raw) <= 44 or len(raw) > MAX_AUDIO:
        raise ValueError("Playback audio was empty or too large.")
    return {"audio": base64.b64encode(raw).decode("ascii"), "mime": "audio/wav", "engine": "local-piper"}
