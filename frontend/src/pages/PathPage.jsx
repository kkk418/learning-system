import { useState } from "react";
import { Card, Button, Space, Tag, message, Statistic, Row, Col, Empty } from "antd";
import { PlayCircleOutlined } from "@ant-design/icons";
import { getStudentId } from "../api";
import MermaidView from "../components/MermaidView.jsx";

function buildMermaid(path) {
  if (!path?.length) return "";
  const lines = ["graph LR"];
  path.forEach((n, i) => {
    const safe = n.title.replace(/"/g, "'");
    const cls = n.is_weak ? `:::weak` : "";
    lines.push(`  ${n.id}["${i + 1}. ${safe}<br/>难度${n.difficulty} · ${n.duration_min}分钟"]${cls}`);
  });
  path.forEach((n) => {
    n.prerequisites.forEach((p) => lines.push(`  ${p} --> ${n.id}`));
  });
  lines.push("classDef weak fill:#ffe7ba,stroke:#fa8c16,stroke-width:2px;");
  return lines.join("\n");
}

export default function PathPage() {
  const studentId = getStudentId();
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);

  const generate = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/path/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ student_id: studentId }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setData(json);
      message.success("路径已生成");
    } catch (e) {
      message.error(e.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Space direction="vertical" size="large" style={{ width: "100%" }}>
      <Card>
        <Space>
          <Button type="primary" icon={<PlayCircleOutlined />} loading={loading} onClick={generate}>
            生成个性化学习路径
          </Button>
          <span style={{ color: "#666" }}>基于知识图谱拓扑排序 + 画像微调</span>
        </Space>
      </Card>

      {data ? (
        <>
          <Card>
            <Row gutter={16}>
              <Col span={6}><Statistic title="课程" value={data.course} /></Col>
              <Col span={6}><Statistic title="知识点数" value={data.path.length} /></Col>
              <Col span={6}><Statistic title="预计总时长(分钟)" value={data.total_duration_min} /></Col>
              <Col span={6}><Statistic title="规划理由" valueStyle={{ fontSize: 14 }} value={data.reason} /></Col>
            </Row>
          </Card>

          <Card title="拓扑路径图（橙色节点为薄弱点重点章节）">
            <MermaidView chart={buildMermaid(data.path)} />
          </Card>

          <Card title="详细列表">
            {data.path.map((n, i) => (
              <div key={n.id} style={{ padding: "8px 0", borderBottom: "1px dashed #eee" }}>
                <Space>
                  <Tag color="blue">{i + 1}</Tag>
                  <strong>{n.title}</strong>
                  <Tag>难度 {n.difficulty}</Tag>
                  <Tag>{n.duration_min} 分钟</Tag>
                  {n.is_weak && <Tag color="orange">薄弱点重点</Tag>}
                  {n.prerequisites.length > 0 && (
                    <span style={{ color: "#999" }}>前置: {n.prerequisites.join(", ")}</span>
                  )}
                </Space>
              </div>
            ))}
          </Card>
        </>
      ) : (
        <Card>
          <Empty description="点击上方按钮生成路径" />
        </Card>
      )}
    </Space>
  );
}
