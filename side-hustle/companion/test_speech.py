import base64
import unittest
from unittest.mock import patch
from types import SimpleNamespace
from speech import transcribe, speech_available, _audio_bytes

class SpeechTests(unittest.TestCase):
    def test_rejects_bad_payload(self):
        for value in ({}, {"audio":"%%%%", "mime":"audio/webm"}, {"audio":"YWJj", "mime":"text/plain"}):
            with self.assertRaises(ValueError): _audio_bytes(value)

    def test_auto_transcription_not_translation(self):
        model=SimpleNamespace(transcribe=lambda samples, **kw: (self.check_args(kw), SimpleNamespace(language="hi")))
        with patch("speech._load_model",return_value=model),patch("speech._decode",return_value=[0.0]):
            result=transcribe({"audio":base64.b64encode(b"audio").decode(),"mime":"audio/webm"})
        self.assertEqual(result,{"text":"नमस्ते hello", "language":"hi", "engine":"local-whisper"})

    def check_args(self, kw):
        self.assertNotIn("language",kw)
        self.assertEqual(kw["task"],"transcribe")
        return [SimpleNamespace(text="नमस्ते hello")]

    def test_no_automatic_download(self):
        with patch.dict("os.environ",{"MYAI_WHISPER_MODEL":""}): self.assertFalse(speech_available())

    def test_piper_does_not_accept_arbitrary_model_paths(self):
        from speech import synthesize
        with patch("speech.playback_languages",return_value=[]):
            with self.assertRaisesRegex(ValueError,"not configured"):
                synthesize({"text":"हैलो","language":"hi","model":"https://evil.example/model.onnx"})
        with self.assertRaises(ValueError):
            synthesize({"text":"x"*401,"language":"hi"})
