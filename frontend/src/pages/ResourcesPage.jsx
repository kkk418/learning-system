import { useState } from "react";
import { Card, Form, Input, Button, Select, Steps, Tabs, Tag, message, Empty, Radio } from "antd";
import { ThunderboltOutlined } from "@ant-design/icons";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";
import { postSSE, getStudentId } from "../api";
import MermaidView from "../components/MermaidView.jsx";

const STEPS = [
  { key: "designer", label: "大纲设计" },
  { key: "doc", label: "课程文档" },
  { key: "quiz", label: "练习题" },
  { key: "mindmap", label: "思维导图" },
  { key: "code", label: "代码案例" },
  { key: "video", label: "视频脚本" },
];

const PRESETS = [
  { id: "linear_regression", title: "线性回归" },
  { id: "logistic_regression", title: "逻辑回归" },
  { id: "gradient_descent", title: "梯度下降" },
  { id: "decision_tree", title: "决策树" },
  { id: "neural_network", title: "神经网络入门" },
  { id: "cnn", title: "卷积神经网络" },
];

function QuizView({ raw }) {
  let parsed;
  try { parsed = JSON.parse(raw); } catch { parsed = []; }
  if (!Array.isArray(parsed) || !parsed.length) return <Empty description="题目为空" />;
  return parsed.map((q, i) => (
    <QuizItem key={i} index={i} item={q} />
  ));
}

function QuizItem({ index, item }) {
  const [pick, setPick] = useState(null);
  return (
    <div style={{ padding: "12px 0", borderBottom: "1px dashed #eee" }}>
      <div style={{ marginBottom: 8 }}><strong>{index + 1}. {item.q}</strong></div>
      <Radio.Group value={pick} onChange={(e) => setPick(e.target.value)}>
        {(item.options || []).map((opt) => (
          <Radio key={opt} value={opt[0]} style={{ display: "block", margin: "4px 0" }}>{opt}</Radio>
        ))}
      </Radio.Group>
      {pick && (
        <div style={{ marginTop: 8 }}>
          {pick === item.answer ? <Tag color="green">回答正确</Tag> : <Tag color="red">正确答案：{item.answer}</Tag>}
          <div style={{ color: "#666", marginTop: 4 }}>{item.explanation}</div>
        </div>
      )}
    </div>
  );
}

export default function ResourcesPage() {
  const studentId = getStudentId();
  const [form] = Form.useForm();
  const [progress, setProgress] = useState({});
  const [resources, setResources] = useState({});
  const [busy, setBusy] = useState(false);

  const start = async ({ chapter_id, chapter_title }) => {
    setBusy(true);
    setProgress({});
    setResources({});
    try {
      await postSSE(
        "/api/v1/resources/generate",
        { student_id: studentId, chapter_id, chapter_title },
        (ev) => {
          if (ev.event === "progress") {
            setProgress((p) => ({ ...p, [ev.data.step]: ev.data.status }));
          } else if (ev.event === "result") {
            setResources((r) => ({ ...r, [ev.data.type]: ev.data }));
          } else if (ev.event === "blocked") {
            message.warning(`${ev.data.step} 被安全过滤拦截：${ev.data.reason}`);
          } else if (ev.event === "done") {
            message.success("生成完成");
          }
        }
      );
    } catch (e) {
      message.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const stepStatus = (key) => {
    const v = progress[key];
    if (v === "done") return "finish";
    if (v === "running") return "process";
    return "wait";
  };
  const currentStep = (() => {
    const order = STEPS.map((s) => s.key);
    const running = order.findIndex((k) => progress[k] === "running");
    if (running >= 0) return running;
    const done = order.filter((k) => progress[k] === "done").length;
    return Math.min(done, order.length - 1);
  })();

  const tabs = [];
  if (resources.document) {
    tabs.push({
      key: "document", label: "文档",
      children: (
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            code({ inline, className, children }) {
              const lang = /language-(\w+)/.exec(className || "")?.[1];
              if (inline) return <code>{children}</code>;
              return <SyntaxHighlighter style={oneDark} language={lang}>{String(children).replace(/\n$/, "")}</SyntaxHighlighter>;
            },
          }}
        >
          {resources.document.data}
        </ReactMarkdown>
      ),
    });
  }
  if (resources.mindmap) {
    tabs.push({ key: "mindmap", label: "思维导图", children: <MermaidView chart={resources.mindmap.data} /> });
  }
  if (resources.quiz) {
    tabs.push({ key: "quiz", label: "练习题", children: <QuizView raw={resources.quiz.data} /> });
  }
  if (resources.code) {
    const code = resources.code.data.replace(/^```\w*\n?|```$/g, "").trim();
    tabs.push({
      key: "code", label: "代码案例",
      children: <SyntaxHighlighter style={oneDark} language="python">{code}</SyntaxHighlighter>,
    });
  }
  if (resources.video_script) {
    tabs.push({
      key: "video_script", label: "视频脚本",
      children: <pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit" }}>{resources.video_script.data}</pre>,
    });
  }

  return (
    <>
      <Card title="多Agent资源生成" style={{ marginBottom: 16 }}>
        <Form
          form={form}
          layout="inline"
          onFinish={start}
          initialValues={{ chapter_id: "linear_regression", chapter_title: "线性回归" }}
        >
          <Form.Item name="chapter_id" label="章节ID" rules={[{ required: true }]} style={{ minWidth: 220 }}>
            <Select
              options={PRESETS.map((p) => ({ value: p.id, label: p.title }))}
              onChange={(v) => {
                const found = PRESETS.find((p) => p.id === v);
                if (found) form.setFieldValue("chapter_title", found.title);
              }}
            />
          </Form.Item>
          <Form.Item name="chapter_title" label="标题" rules={[{ required: true }]}>
            <Input style={{ width: 240 }} />
          </Form.Item>
          <Form.Item>
            <Button type="primary" htmlType="submit" loading={busy} icon={<ThunderboltOutlined />}>
              开始生成
            </Button>
          </Form.Item>
        </Form>
        <div style={{ marginTop: 24 }}>
          <Steps
            current={currentStep}
            items={STEPS.map((s) => ({ title: s.label, status: stepStatus(s.key) }))}
            size="small"
          />
        </div>
      </Card>

      <Card title="生成结果">
        {tabs.length ? <Tabs items={tabs} /> : <Empty description="暂无内容，先选择章节开始生成" />}
      </Card>
    </>
  );
}
