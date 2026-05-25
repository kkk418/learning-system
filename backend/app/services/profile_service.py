import json
import re
from app.models.profile import StudentProfile
from app.services.spark import spark_complete, spark_stream
from typing import AsyncIterator

_profiles: dict[str, StudentProfile] = {}

EXTRACT_PROMPT = """你是一个学生画像提取助手。根据以下对话历史，提取学生的学习画像信息，以JSON格式返回。
字段说明：
- cognitive_style: "视觉型"/"逻辑型"/"阅读型" 之一，无法判断则null
- learning_pace: "快"/"中"/"慢" 之一，无法判断则null
- weak_points: 字符串数组，提到的薄弱知识点
- preferred_resources: 字符串数组，如["视频","练习题","代码"]
- learning_goal: 字符串，学习目标

只返回JSON，不要其他内容。"""


def get_profile(student_id: str) -> StudentProfile:
    if student_id not in _profiles:
        _profiles[student_id] = StudentProfile(student_id=student_id)
    return _profiles[student_id]


def _should_extract(history: list[dict]) -> bool:
    user_turns = sum(1 for m in history if m["role"] == "user")
    return user_turns >= 3 and user_turns % 3 == 0


async def _extract_and_update(profile: StudentProfile):
    history_text = "\n".join(f"{m['role']}: {m['msg']}" for m in profile.interaction_history[-12:])
    messages = [
        {"role": "system", "content": EXTRACT_PROMPT},
        {"role": "user", "content": history_text},
    ]
    raw = await spark_complete(messages, temperature=0.3)
    try:
        match = re.search(r"\{.*\}", raw, re.DOTALL)
        if match:
            data = json.loads(match.group())
            for field in ("cognitive_style", "learning_pace", "learning_goal"):
                if data.get(field):
                    setattr(profile, field, data[field])
            for field in ("weak_points", "preferred_resources"):
                if data.get(field):
                    existing = set(getattr(profile, field))
                    existing.update(data[field])
                    setattr(profile, field, list(existing))
    except (json.JSONDecodeError, AttributeError):
        pass


async def chat_and_update(student_id: str, message: str) -> AsyncIterator[dict]:
    profile = get_profile(student_id)
    profile.interaction_history.append({"role": "user", "msg": message})

    system_msg = (
        "你是一个友好的学习顾问，通过自然对话了解学生的学习情况。"
        "在对话中自然地询问：学习目标、知识基础、学习风格、薄弱点、偏好的学习资源形式。"
        "不要一次问太多问题，保持对话自然流畅。"
    )
    messages = [{"role": "system", "content": system_msg}]
    for h in profile.interaction_history[-10:]:
        messages.append({"role": h["role"] if h["role"] != "system" else "assistant", "content": h["msg"]})

    reply_chunks = []
    async for chunk in spark_stream(messages):
        reply_chunks.append(chunk)
        yield {"reply": chunk, "profile_update": None}

    reply = "".join(reply_chunks)
    profile.interaction_history.append({"role": "assistant", "msg": reply})

    profile_update = None
    if _should_extract(profile.interaction_history):
        await _extract_and_update(profile)
        profile_update = profile.model_dump(exclude={"interaction_history"})

    if profile_update:
        yield {"reply": "", "profile_update": profile_update}
