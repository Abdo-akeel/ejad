"use client";
import { Bar, BarChart, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/** ألوان بيانات من عائلة الهوية، اجتازت فحص عمى الألوان. الثاني فاتح، فالأرقام تُكتب دائماً على الأعمدة */
const COLORS = ["#4f6f25", "#c98a3c"];
const INK = "#222624";
const MUTED = "#5c625d";
const fmt = (v: unknown) => new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(Number(v));

type Row = { name: string } & Record<string, string | number>;
/** أعمدة أفقية: الأسماء العربية طويلة، فتُكتب في عمود الأسماء كاملة */
export function Bars({ data, series, label, names: title = {}, unit }: { data: Row[]; series: string[]; label: string; names?: Record<string, string>; unit?: string }) {
  const height = data.length * (series.length * 20 + 22) + (series.length > 1 ? 44 : 12);
  const names = Math.min(150, Math.max(...data.map((d) => d.name.length)) * 7.5 + 12);
  return (
    <figure aria-label={label}>
      <div style={{ height }} dir="ltr" aria-hidden>
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 320, height }}>
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 0, left: 44, bottom: 0 }} barGap={2} barCategoryGap={10}>
            <XAxis type="number" reversed hide domain={[0, "dataMax"]} />
            <YAxis type="category" dataKey="name" orientation="right" width={names} axisLine={{ stroke: "#d8cec0" }} tickLine={false} tick={<Tick />} interval={0} />
            <Tooltip cursor={{ fill: "#f7f4ee" }} formatter={(v) => (unit ? `${fmt(v)} ${unit}` : fmt(v))} contentStyle={{ direction: "rtl", borderRadius: 8, borderColor: "#d8cec0", color: INK, fontFamily: "inherit" }} itemStyle={{ color: INK }} />
            {series.length > 1 && <Legend verticalAlign="top" align="right" iconType="square" iconSize={10} formatter={(v) => <span style={{ color: INK, marginInline: 6 }}>{v}</span>} />}
            {/* المحور معكوس لليمين، فطرف العمود في Recharts هو right */}
            {series.map((s, i) => (
              <Bar key={s} dataKey={s} name={title[s] ?? s} fill={COLORS[i]} barSize={18} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                <LabelList dataKey={s} position="right" offset={6} formatter={fmt} fill={INK} fontSize={12} />
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-2">
        <summary className="link text-sm">عرض كجدول</summary>
        <table className="table mt-2">
          <thead>
            <tr>
              <th>البند</th>
              {series.map((s) => (
                <th key={s}>{title[s] ?? s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.name}>
                <td>{d.name}</td>
                {series.map((s) => (
                  <td key={s}>
                    <bdi className="num">{fmt(d[s])}</bdi>{unit && ` ${unit}`}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
function Tick({ x, y, payload }: { x?: number; y?: number; payload?: { value: string } }) {
  return (
    <text x={Number(x) + 6} y={y} dy={4} textAnchor="end" direction="rtl" fontSize={12} fill={MUTED}>
      {payload?.value}
    </text>
  );
}
