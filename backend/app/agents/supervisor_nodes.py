import json
import re
from langchain_core.messages import AIMessage, HumanMessage
from app.models.supervisor import SupervisorState
from app.services.spark import spark_complete
from app.services.profile_service import get_profile, chat_and_update
from app.services.path_service import plan_path
from app.services.safety_service import keyword_check, llm_check


SUPERVISOR_PROMPT = """你是一个学习平台的**中台调度Agent**。你有四个专业Agent可以调用：

1. **profile_agent** — 学习画像构建：通过对话了解学生的认知风格、学习节奏、薄弱点、偏好资源、学习目标。
   适用场景：学生自我介绍、描述学习情况、讨论学习习惯、想了解自己的学习画像。

2. **path_agent** — 学习路径规划：基于知识图谱和学生画像，生成个性化学习路径（Mermaid流程图）。
   适用场景：规划学习路线、"下一步学什么"、"帮我制定学习计划"。

3. **resource_agent** — 学习资源生成：为指定章节生成课程文档、练习题、思维导图、代码案例、视频脚本。
   适用场景：想看某个章节的学习材料、"帮我生成XX章节的资料"。
   需要提取章节信息放入params字段：{"chapter_id": "章节id", "chapter_title": "章节标题"}

4. **qa_agent** — 智能答疑：基于课程知识库回答具体的知识性问题，带来源引用。
   适用场景：问具体知识点、概念解释、代码问题、数学公式。

你的任务：
- 分析用户消息，判断应该调用哪个Agent。
- 如果用户需求跨越多个Agent（如"根据我的薄弱点制定学习路径"需要先画像→再路径），标记为composite并按执行顺序列出tasks。
- 输出严格的JSON，不要任何额外文字。

返回JSON格式：
{"intent": "<intent>", "reasoning": "<一句话理由>", "tasks": ["<agent名>", ...], "params": {}}

注意：
- 单Agent：intent填对应的agent名，tasks填单元素数组
- 多Agent协同：intent填"composite"，tasks按执行顺序列出所需agent名
- 闲聊/问候：intent填"profile"（让画像Agent进行自然对话了解学生）
- 无法判断：intent填"unknown"
- params是可选的，只在resource_agent需要提取章节信息时填写

课程知识图谱中的章节（供resource_agent提取时参考）：
- ml_intro: 机器学习概述
- linear_algebra: 线性代数基础
- probability: 概率论基础
- linear_regression: 线性回归
- logistic_regression: 逻辑回归
- gradient_descent: 梯度下降
- decision_tree: 决策树
- svm: 支持向量机
- neural_network: 神经网络入门
- cnn: 卷积神经网络

示例1:
用户："你好，我是计算机专业大三学生，刚接触机器学习"
→ {"intent":"profile","reasoning":"学生做自我介绍，适合画像Agent深入了解","tasks":["profile_agent"],"params":{}}

示例2:
用户："我线性回归学得不太好，帮我规划学习路径"
→ {"intent":"composite","reasoning":"需要先分析薄弱点（画像）再生成个性化路径","tasks":["profile_agent","path_agent"],"params":{}}

示例3:
用户："什么是梯度下降？"
→ {"intent":"qa","reasoning":"具体知识点提问","tasks":["qa_agent"],"params":{}}

示例4:
用户："帮我生成线性回归的学习资料"
→ {"intent":"resource_agent","reasoning":"请求生成章节学习资源","tasks":["resource_agent"],"params":{"chapter_id":"linear_regression","chapter_title":"线性回归"}}
"""


# ── safety node ──

async def safety_node(state: SupervisorState) -> dict:
    msgs = state.get("messages", [])
    user_msg = msgs[-1].content if msgs else ""

    ok, reason = keyword_check(user_msg)
    if not ok:
        return {
            "safe": False,
            "safety_reason": reason,
            "messages": [AIMessage(content=f"[安全拦截] {reason}")],
        }

    if len(user_msg) > 50:
        ok, reason = await llm_check(user_msg)
        if not ok:
            return {
                "safe": False,
                "safety_reason": reason,
                "messages": [AIMessage(content=f"[安全拦截] {reason}")],
            }

    return {"safe": True, "safety_reason": ""}


# ── supervisor node ──

async def supervisor_node(state: SupervisorState) -> dict:
    msgs = state.get("messages", [])
    user_msg = msgs[-1].content if msgs else ""

    llm_msgs = [
        {"role": "system", "content": SUPERVISOR_PROMPT},
        {"role": "user", "content": user_msg},
    ]

    raw = await spark_complete(llm_msgs, temperature=0.1)

    intent = "unknown"
    tasks = []
    params = {}
    reasoning = ""

    try:
        match = re.search(r"\{.*\}", raw, re.DOTALL)
        if match:
            data = json.loads(match.group())
            intent = data.get("intent", "unknown")
            tasks = data.get("tasks", [])
            params = data.get("params", {})
            reasoning = data.get("reasoning", "")
    except (json.JSONDecodeError, AttributeError):
        pass

    if not tasks and intent != "unknown":
        tasks = [f"{intent}_agent"]

    return {
        "intent": intent,
        "pending_tasks": tasks,
        "params": params,
        "current_agent": tasks[0] if tasks else "",
        "messages": [AIMessage(content=f"[中台调度] intent={intent}, tasks={tasks}, {reasoning}")],
        "iteration_count": state.get("iteration_count", 0) + 1,
    }


# ── profile agent node ──

async def profile_agent_node(state: SupervisorState) -> dict:
    student_id = state.get("student_id", "default")
    msgs = state.get("messages", [])
    user_msg = msgs[-1].content if msgs else ""

    reply_chunks = []
    profile_update = None

    async for chunk in chat_and_update(student_id, user_msg):
        if chunk.get("reply"):
            reply_chunks.append(chunk["reply"])
        if chunk.get("profile_update"):
            profile_update = chunk["profile_update"]

    full_reply = "".join(reply_chunks)

    profile = get_profile(student_id)

    result = dict(state.get("result", {}))
    result["profile"] = {
        "reply": full_reply,
        "profile_update": profile_update,
    }

    return {
        "messages": [AIMessage(content=full_reply)],
        "result": result,
        "student_profile": profile.model_dump(exclude={"interaction_history"}),
        "current_agent": "",
    }


# ── path agent node ──

async def path_agent_node(state: SupervisorState) -> dict:
    profile_data = state.get("student_profile", {})

    target = None
    params = state.get("params", {})
    if params.get("chapter_id"):
        target = params["chapter_id"]

    path_result = await plan_path(profile_data, target)

    result = dict(state.get("result", {}))
    result["path"] = path_result

    summary = (
        f"已生成个性化学习路径：{path_result['reason']}\n"
        f"共 {len(path_result['path'])} 个知识点，"
        f"预计 {path_result['total_duration_min']} 分钟。"
    )

    return {
        "messages": [AIMessage(content=summary)],
        "result": result,
        "current_agent": "",
    }


# ── qa agent node ──

async def qa_agent_node(state: SupervisorState) -> dict:
    student_id = state.get("student_id", "default")
    msgs = state.get("messages", [])
    user_msg = msgs[-1].content if msgs else ""

    context_chapter = state.get("params", {}).get("chapter_id", "")

    qa_result = await answer_question(student_id, user_msg, context_chapter)

    result = dict(state.get("result", {}))
    result["qa"] = qa_result

    return {
        "messages": [AIMessage(content=qa_result["answer"])],
        "result": result,
        "current_agent": "",
    }


# ── resource agent node ──

async def resource_agent_node(state: SupervisorState) -> dict:
    params = state.get("params", {})

    resource_chapter_id = params.get("chapter_id", "linear_regression")
    resource_chapter_title = params.get("chapter_title", "线性回归")

    init_state = {
        "student_profile": state.get("student_profile", {}),
        "chapter_id": resource_chapter_id,
        "chapter_title": resource_chapter_title,
        "outline": "",
        "doc_content": "",
        "quiz_list": [],
        "mindmap_mermaid": "",
        "code_example": "",
        "video_script": "",
        "current_step": "",
        "messages": [],
    }

    from app.agents.resource_graph import resource_graph

    final_state = await resource_graph.ainvoke(init_state)

    result = dict(state.get("result", {}))
    result["resources"] = {
        "chapter_id": resource_chapter_id,
        "chapter_title": resource_chapter_title,
        "doc_content": final_state.get("doc_content", ""),
        "quiz_list": final_state.get("quiz_list", []),
        "mindmap_mermaid": final_state.get("mindmap_mermaid", ""),
        "code_example": final_state.get("code_example", ""),
        "video_script": final_state.get("video_script", ""),
    }

    return {
        "messages": [AIMessage(content=f"已为「{resource_chapter_title}」生成5类学习资源：课程文档、练习题、思维导图、代码案例、视频脚本。")],
        "result": result,
        "current_agent": "",
    }


# ── router functions ──

def router_from_supervisor(state: SupervisorState) -> str:
    if not state.get("safe", True):
        return "__end__"
    pending = list(state.get("pending_tasks", []))
    if pending:
        next_agent = pending.pop(0)
        state["pending_tasks"] = pending
        return next_agent
    return "__end__"


def router_after_agent(state: SupervisorState) -> str:
    iteration = state.get("iteration_count", 0)
    if iteration >= 8:
        return "__end__"
    pending = list(state.get("pending_tasks", []))
    if pending:
        next_agent = pending.pop(0)
        state["pending_tasks"] = pending
        return next_agent
    return "__end__"
