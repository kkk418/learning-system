import ReactECharts from "echarts-for-react";

const DIM = [
  { key: "knowledge_base", label: "知识基础" },
  { key: "cognitive_style", label: "认知风格" },
  { key: "learning_pace", label: "学习节奏" },
  { key: "weak_points", label: "薄弱点覆盖" },
  { key: "preferred_resources", label: "资源偏好" },
  { key: "learning_goal", label: "学习目标" },
];

function score(profile, key) {
  if (key === "knowledge_base") {
    const map = profile?.knowledge_map || {};
    const vals = Object.values(map);
    if (!vals.length) return 0;
    return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100);
  }
  if (key === "weak_points") return Math.min(100, (profile?.weak_points?.length || 0) * 25);
  if (key === "preferred_resources") return Math.min(100, (profile?.preferred_resources?.length || 0) * 33);
  return profile?.[key] ? 100 : 0;
}

export default function ProfileRadar({ profile }) {
  const data = DIM.map((d) => score(profile, d.key));
  const option = {
    tooltip: {},
    radar: {
      indicator: DIM.map((d) => ({ name: d.label, max: 100 })),
      shape: "polygon",
      splitNumber: 4,
    },
    series: [
      {
        type: "radar",
        data: [{ value: data, name: "画像完整度", areaStyle: { opacity: 0.25 } }],
      },
    ],
  };
  return <ReactECharts option={option} style={{ height: 320 }} />;
}
