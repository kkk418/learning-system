from langchain_community.vectorstores import Chroma
from langchain_community.embeddings import HuggingFaceEmbeddings
from langchain.text_splitter import RecursiveCharacterTextSplitter
from app.core.config import settings
from app.services.spark import spark_complete

_embeddings = None
_vectorstore: Chroma | None = None


def get_embeddings() -> HuggingFaceEmbeddings:
    global _embeddings
    if _embeddings is None:
        _embeddings = HuggingFaceEmbeddings(model_name="paraphrase-multilingual-MiniLM-L12-v2")
    return _embeddings


def get_vectorstore() -> Chroma:
    global _vectorstore
    if _vectorstore is None:
        _vectorstore = Chroma(
            persist_directory=settings.chroma_path,
            embedding_function=get_embeddings(),
        )
    return _vectorstore


def ingest_documents(docs: list[dict]):
    splitter = RecursiveCharacterTextSplitter(chunk_size=500, chunk_overlap=50)
    texts, metadatas = [], []
    for doc in docs:
        chunks = splitter.split_text(doc["title"] + "\n" + doc["content"])
        for chunk in chunks:
            texts.append(chunk)
            metadatas.append({"chapter": doc["chapter"], "section": doc.get("section", ""), "id": doc["id"]})
    get_vectorstore().add_texts(texts, metadatas=metadatas)


async def answer_question(student_id: str, question: str, context_chapter: str = "") -> dict:
    vs = get_vectorstore()
    filter_dict = {"chapter": context_chapter} if context_chapter else None
    docs = vs.similarity_search(question, k=3, filter=filter_dict)

    if not docs:
        docs = vs.similarity_search(question, k=3)

    context = "\n\n".join(f"[{d.metadata['chapter']} {d.metadata['section']}]\n{d.page_content}" for d in docs)
    sources = [{"chapter": d.metadata["chapter"], "section": d.metadata["section"]} for d in docs]

    prompt = f"""你是一个课程助教。请根据以下参考资料回答学生的问题。
如果参考资料中没有相关信息，请明确说明"根据现有资料无法回答"，不要编造内容。

参考资料：
{context}

学生问题：{question}

请给出准确、清晰的回答，可以包含代码示例。"""

    answer = await spark_complete([{"role": "user", "content": prompt}], temperature=0.3)
    return {"answer": answer, "sources": sources}
