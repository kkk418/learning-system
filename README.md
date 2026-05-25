# 多智能体个性化学习系统

第十五届中国软件杯 A 组（科大讯飞赛题）作品。基于讯飞星火大模型 + LangGraph 多智能体协同，构建对话式学情画像、个性化学习路径、多模态资源生成与检索增强答疑的一体化学习平台。

## 模块

| 模块 | 实现 |
|---|---|
| 对话画像 | 6维度（知识基础/认知风格/学习节奏/薄弱点/资源偏好/学习目标），LLM 抽取，3轮触发更新 |
| 资源生成 | LangGraph StateGraph，1个 Designer 节点 + 5 个并行生成节点（文档/思维导图/练习题/代码/视频脚本） |
| 路径规划 | NetworkX 拓扑排序 + 星火个性化重排，输出 Mermaid 流程图 |
| 智能答疑 | Chroma + HuggingFace 多语言嵌入，chunk_size=500 / overlap=50 / top_k=3，带引用来源 |
| 内容安全 | 关键词黑名单 + LLM 审核双层，输入和输出双向过滤 |

## 技术栈

- 后端：Python 3.10+ / FastAPI / LangChain / LangGraph / Chroma / sentence-transformers / NetworkX
- 大模型：讯飞星火 Spark 3.5（WebSocket 流式）
- 前端：React 18 / Vite / Ant Design 5 / ECharts / Mermaid / react-markdown

## 启动

### 1. 后端

```bash
cd backend
python -m venv .venv
.venv/Scripts/activate     # Windows
# source .venv/bin/activate  # macOS/Linux
pip install -r requirements.txt
cp .env.example .env       # Windows: copy .env.example .env
# 编辑 .env，填入星火 APP_ID / API_KEY / API_SECRET
uvicorn main:app --reload --port 8000
```

### 2. 前端

```bash
cd frontend
npm install
npm run dev
# 打开 http://localhost:3000
```

## 演示流程

1. 进入 **画像构建**，与系统对话 3 轮以上，右侧雷达图与字段会自动更新
2. 进入 **学习路径**，点击「生成个性化路径」，得到符合画像的拓扑顺序与 Mermaid 流程图
3. 进入 **资源生成**，选择章节，观察 5 类资源并行流式产出
4. 进入 **智能答疑**，限定章节后提问，得到带引用来源的回答

## 目录结构

```
learning-system/
├── backend/
│   ├── app/
│   │   ├── agents/resource_graph.py    # 5节点并行 LangGraph
│   │   ├── api/routes.py               # FastAPI 路由 + SSE
│   │   ├── core/config.py
│   │   ├── models/                     # Pydantic 数据模型
│   │   └── services/
│   │       ├── spark.py                # 星火 WebSocket 客户端
│   │       ├── profile_service.py      # 画像抽取与维护
│   │       ├── path_service.py         # 拓扑排序 + LLM 重排
│   │       ├── rag_service.py          # Chroma 向量检索
│   │       └── safety_service.py       # 关键词 + LLM 审核
│   ├── data/knowledge_graph.json       # 课程知识图谱样例
│   ├── main.py
│   └── requirements.txt
└── frontend/
    └── src/
        ├── pages/                      # 4 个页面：Profile / Path / Resources / QA
        ├── components/                 # ProfileRadar / MermaidView
        └── api.js                      # SSE-over-fetch 封装
```

## 备注

- 知识库默认为空，首次使用智能答疑前需调用 `app.services.rag_service.ingest_documents` 注入文档（或先在资源生成页生成一批文档再 ingest）
- 画像保存在内存字典中，仅供赛事 demo；正式部署需替换为持久化存储
