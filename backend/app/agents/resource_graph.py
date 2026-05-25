import json
import re
from langgraph.graph import StateGraph, END
from app.models.resource import ResourceGenState
from app.services.spark import spark_complete

OUTLINE_PROMPT = """你是一位课程设计师。为"{title}"章节生成一份结构化学习大纲。
学生画像：{profile}
要求：返回5-7个知识点，每点一行，格式：1. 知识点名称：简短说明"""

DOC_PROMPT = """根据以下大纲，为"{title}"章节编写详细的Markdown学习文档。
大纲：
{outline}
要求：每个知识点300字左右，包含概念解释、公式（如有）、实际意义。直接输出Markdown。"""

QUIZ_PROMPT = """根据以下大纲，为"{title}"章节生成5道练习题。
大纲：{outline}
严格按JSON格式返回，不要其他内容：
{{"questions":[{{"q":"题目","options":["A.","B.","C.","D."],"answer":"A","explanation":"解析"}}]}}"""

MINDMAP_PROMPT = """将以下大纲转换为Mermaid思维导图代码。
章节：{title}
大纲：{outline}
只返回mindmap代码块，格式：
```mermaid
mindmap
  root({title})
    ...
```"""

CODE_PROMPT = """为"{title}"章节的核心算法/概念编写Python代码示例。
大纲：{outline}
要求：代码完整可运行，包含注释，展示最核心的1-2个概念。直接输出代码。"""

VIDEO_PROMPT = """为"{title}"章节编写一段5分钟的教学视频讲解脚本。
大纲：{outline}
学生画像：{profile}
要求：口语化，生动有趣，适合TTS朗读，约800字。"""


def _profile_summary(profile: dict) -> str:
    parts = []
    if profile.get("cognitive_style"):
        parts.append(f"认知风格:{profile['cognitive_style']}")
    if profile.get("learning_pace"):
        parts.append(f"学习节奏:{profile['learning_pace']}")
    if profile.get("weak_points"):
        parts.append(f"薄弱点:{','.join(profile['weak_points'][:3])}")
    return "；".join(parts) if parts else "通用学生"


async def designer_node(state: ResourceGenState) -> dict:
    prompt = OUTLINE_PROMPT.format(title=state["chapter_title"], profile=_profile_summary(state["student_profile"]))
    outline = await spark_complete([{"role": "user", "content": prompt}], temperature=0.5)
    return {"outline": outline, "current_step": "designer"}


async def doc_node(state: ResourceGenState) -> dict:
    prompt = DOC_PROMPT.format(title=state["chapter_title"], outline=state["outline"])
    content = await spark_complete([{"role": "user", "content": prompt}])
    return {"doc_content": content, "current_step": "doc"}


async def quiz_node(state: ResourceGenState) -> dict:
    prompt = QUIZ_PROMPT.format(title=state["chapter_title"], outline=state["outline"])
    raw = await spark_complete([{"role": "user", "content": prompt}], temperature=0.3)
    try:
        match = re.search(r"\{.*\}", raw, re.DOTALL)
        quiz_list = json.loads(match.group())["questions"] if match else []
    except (json.JSONDecodeError, KeyError):
        quiz_list = []
    return {"quiz_list": quiz_list, "current_step": "quiz"}


async def mindmap_node(state: ResourceGenState) -> dict:
    prompt = MINDMAP_PROMPT.format(title=state["chapter_title"], outline=state["outline"])
    raw = await spark_complete([{"role": "user", "content": prompt}], temperature=0.4)
    match = re.search(r"```mermaid\n(.*?)```", raw, re.DOTALL)
    mermaid = match.group(1).strip() if match else raw.strip()
    return {"mindmap_mermaid": mermaid, "current_step": "mindmap"}


async def code_node(state: ResourceGenState) -> dict:
    prompt = CODE_PROMPT.format(title=state["chapter_title"], outline=state["outline"])
    code = await spark_complete([{"role": "user", "content": prompt}])
    return {"code_example": code, "current_step": "code"}


async def video_node(state: ResourceGenState) -> dict:
    prompt = VIDEO_PROMPT.format(
        title=state["chapter_title"],
        outline=state["outline"],
        profile=_profile_summary(state["student_profile"]),
    )
    script = await spark_complete([{"role": "user", "content": prompt}])
    return {"video_script": script, "current_step": "video"}


def build_resource_graph():
    g = StateGraph(ResourceGenState)
    g.add_node("designer", designer_node)
    g.add_node("doc", doc_node)
    g.add_node("quiz", quiz_node)
    g.add_node("mindmap", mindmap_node)
    g.add_node("code", code_node)
    g.add_node("video", video_node)

    g.set_entry_point("designer")
    # doc/quiz/mindmap/code/video 并行，均依赖 designer 输出的 outline
    for node in ("doc", "quiz", "mindmap", "code", "video"):
        g.add_edge("designer", node)
        g.add_edge(node, END)

    return g.compile()


resource_graph = build_resource_graph()
