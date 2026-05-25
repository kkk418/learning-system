import json
import re
from pathlib import Path
import networkx as nx
from app.services.spark import spark_complete

_KG_PATH = Path(__file__).resolve().parent.parent.parent / "data" / "knowledge_graph.json"


def _load_graph() -> tuple[nx.DiGraph, dict]:
    raw = json.loads(_KG_PATH.read_text(encoding="utf-8"))
    g = nx.DiGraph()
    for node in raw["nodes"]:
        g.add_node(node["id"], **node)
    for src, dst in raw["edges"]:
        g.add_edge(src, dst)
    return g, raw


REORDER_PROMPT = """你是一位学习路径规划师。给定一份满足前置依赖的拓扑序章节列表，
请结合学生画像，对**同一依赖层级内**可调换顺序的节点重新排序，使路径更贴合学生。
不能违反依赖：只允许在不破坏拓扑序的前提下做局部调整。

学生画像：{profile}
拓扑序章节（id - 标题 - 难度）：
{nodes}

请返回JSON，格式：
{{"order":["id1","id2",...], "reason":"一句话说明个性化理由"}}
只输出JSON。"""


async def plan_path(profile: dict, target_chapter_id: str | None = None) -> dict:
    g, raw = _load_graph()

    if target_chapter_id and target_chapter_id in g.nodes:
        ancestors = nx.ancestors(g, target_chapter_id) | {target_chapter_id}
        sub = g.subgraph(ancestors).copy()
    else:
        sub = g

    topo_ids = list(nx.topological_sort(sub))
    info = {n["id"]: n for n in raw["nodes"]}

    nodes_text = "\n".join(
        f"- {nid} - {info[nid]['title']} - 难度{info[nid]['difficulty']}"
        for nid in topo_ids
    )
    prompt = REORDER_PROMPT.format(
        profile=_profile_summary(profile),
        nodes=nodes_text,
    )
    raw_resp = await spark_complete([{"role": "user", "content": prompt}], temperature=0.3)

    ordered_ids = topo_ids
    reason = "按依赖关系拓扑排序"
    try:
        match = re.search(r"\{.*\}", raw_resp, re.DOTALL)
        if match:
            data = json.loads(match.group())
            candidate = [nid for nid in data.get("order", []) if nid in info]
            if _is_valid_topo(candidate, sub) and set(candidate) == set(topo_ids):
                ordered_ids = candidate
                reason = data.get("reason", reason)
    except (json.JSONDecodeError, KeyError):
        pass

    weak = set(profile.get("weak_points", []))
    path = []
    for nid in ordered_ids:
        n = info[nid]
        path.append({
            "id": nid,
            "title": n["title"],
            "difficulty": n["difficulty"],
            "duration_min": n["duration_min"],
            "prerequisites": list(sub.predecessors(nid)),
            "is_weak": any(w in n["title"] for w in weak) if weak else False,
        })

    total_min = sum(p["duration_min"] for p in path)
    return {
        "course": raw["course"],
        "path": path,
        "reason": reason,
        "total_duration_min": total_min,
    }


def _is_valid_topo(order: list[str], graph: nx.DiGraph) -> bool:
    pos = {nid: i for i, nid in enumerate(order)}
    for u, v in graph.edges:
        if u not in pos or v not in pos:
            return False
        if pos[u] >= pos[v]:
            return False
    return True


def _profile_summary(profile: dict) -> str:
    parts = []
    if profile.get("cognitive_style"):
        parts.append(f"认知风格:{profile['cognitive_style']}")
    if profile.get("learning_pace"):
        parts.append(f"学习节奏:{profile['learning_pace']}")
    if profile.get("weak_points"):
        parts.append(f"薄弱点:{','.join(profile['weak_points'][:3])}")
    if profile.get("learning_goal"):
        parts.append(f"目标:{profile['learning_goal']}")
    return "；".join(parts) if parts else "通用学生"
