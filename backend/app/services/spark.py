import hashlib
import hmac
import base64
import json
from datetime import datetime, timezone
from urllib.parse import urlencode
from typing import AsyncIterator
import websockets
from app.core.config import settings


def _build_auth_url() -> str:
    host = "spark-api.xf-yun.com"
    path = "/v3.5/chat"
    date = datetime.now(timezone.utc).strftime("%a, %d %b %Y %H:%M:%S GMT")
    signature_origin = f"host: {host}\ndate: {date}\nGET {path} HTTP/1.1"
    signature = base64.b64encode(
        hmac.new(settings.spark_api_secret.encode(), signature_origin.encode(), hashlib.sha256).digest()
    ).decode()
    auth = base64.b64encode(
        f'api_key="{settings.spark_api_key}", algorithm="hmac-sha256", '
        f'headers="host date request-line", signature="{signature}"'.encode()
    ).decode()
    params = {"authorization": auth, "date": date, "host": host}
    return f"wss://{host}{path}?{urlencode(params)}"


async def spark_stream(messages: list[dict], temperature: float = 0.7) -> AsyncIterator[str]:
    url = _build_auth_url()
    payload = {
        "header": {"app_id": settings.spark_app_id, "uid": "user"},
        "parameter": {"chat": {"domain": settings.spark_domain, "temperature": temperature, "max_tokens": 4096}},
        "payload": {"message": {"text": messages}},
    }
    async with websockets.connect(url) as ws:
        await ws.send(json.dumps(payload))
        async for raw in ws:
            data = json.loads(raw)
            choices = data.get("payload", {}).get("choices", {})
            for item in choices.get("text", []):
                if item.get("content"):
                    yield item["content"]
            if data.get("header", {}).get("status") == 2:
                break


async def spark_complete(messages: list[dict], temperature: float = 0.7) -> str:
    chunks = []
    async for chunk in spark_stream(messages, temperature):
        chunks.append(chunk)
    return "".join(chunks)
