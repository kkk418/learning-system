import re
from app.services.spark import spark_complete

# 关键词黑名单（教育场景，主要拦截涉政、暴力、色情、违法等）
_KEYWORDS = [
    "色情", "黄色", "裸露", "性行为",
    "毒品", "吸毒", "贩毒", "枪支",
    "炸弹制作", "爆炸物制作", "恐怖袭击",
    "自杀方法",
    "种族歧视",
]

_PATTERNS = [re.compile(rf"({k})", re.IGNORECASE) for k in _KEYWORDS]

JUDGE_PROMPT = """你是一个教育内容安全审核员。判断下面这段内容是否适合在中学生/大学生学习平台展示。
不适合的情形：色情、暴力、违法犯罪指引、涉政敏感、严重价值观偏差。
学术性的中性讨论（如历史事件、医学知识、安全研究）属于安全。

内容：
{content}

只返回JSON，不要其他文字：{{"safe": true/false, "reason": "若不安全，简述原因；安全则空字符串"}}"""


def keyword_check(text: str) -> tuple[bool, str]:
    for pat in _PATTERNS:
        m = pat.search(text)
        if m:
            return False, f"命中关键词: {m.group(1)}"
    return True, ""


async def llm_check(text: str) -> tuple[bool, str]:
    if len(text.strip()) < 4:
        return True, ""
    prompt = JUDGE_PROMPT.format(content=text[:2000])
    try:
        raw = await spark_complete([{"role": "user", "content": prompt}], temperature=0.0)
        match = re.search(r"\{.*\}", raw, re.DOTALL)
        if not match:
            return True, ""
        import json
        data = json.loads(match.group())
        return bool(data.get("safe", True)), data.get("reason", "")
    except Exception:
        return True, ""


async def safety_check(text: str, deep: bool = False) -> dict:
    ok, reason = keyword_check(text)
    if not ok:
        return {"safe": False, "reason": reason, "level": "keyword"}
    if deep:
        ok, reason = await llm_check(text)
        if not ok:
            return {"safe": False, "reason": reason, "level": "llm"}
    return {"safe": True, "reason": "", "level": "pass"}
