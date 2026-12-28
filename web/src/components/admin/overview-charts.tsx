"use client";

import React from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AttendanceTrendPoint } from "@/types/domain";

export function AttendanceTrendChart({
  data,
}: {
  data: AttendanceTrendPoint[];
}) {
  return (
    <div className="h-[225px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 14, left: -22, bottom: 0 }}>
          <defs>
            <linearGradient id="timahTrendFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#1654AC" stopOpacity={0.18} />
              <stop offset="95%" stopColor="#1654AC" stopOpacity={0.01} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="#edf1f7" strokeDasharray="0" />
          <XAxis
            dataKey="dayLabel"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#3E5C74", fontSize: 12, fontWeight: 500 }}
            dy={8}
          />
          <YAxis
            domain={[0, 30]}
            ticks={[0, 10, 20, 30]}
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#3E5C74", fontSize: 12 }}
          />
          <Tooltip
            contentStyle={{
              borderRadius: "10px",
              border: "1px solid #DFE5EE",
              fontSize: "12px",
              color: "#14223A",
            }}
            formatter={(value: number) => [`${value} peserta`, "Hadir"]}
            labelFormatter={(label) => `Tanggal ${label} Des 2026`}
          />
          <Area
            type="monotone"
            dataKey="present"
            stroke="#1654AC"
            strokeWidth={2.5}
            fill="url(#timahTrendFill)"
            dot={{ r: 4, fill: "#FFFFFF", stroke: "#1654AC", strokeWidth: 2 }}
            activeDot={{ r: 5, fill: "#1654AC", stroke: "#FFFFFF", strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

interface DonutSegment {
  name: string;
  value: number;
  color: string;
}

export function TodayStatusDonut({
  total,
  segments,
}: {
  total: number;
  segments: DonutSegment[];
}) {
  const nonZero = segments.filter((s) => s.value > 0);
  const chartData =
    nonZero.length > 0 ? nonZero : [{ name: "Kosong", value: 1, color: "#DFE5EE" }];

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative h-[196px] w-[196px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={chartData}
              dataKey="value"
              nameKey="name"
              cx="50%"
              cy="50%"
              innerRadius={64}
              outerRadius={88}
              paddingAngle={2}
              stroke="#FFFFFF"
              strokeWidth={2}
            >
              {chartData.map((entry) => (
                <Cell key={entry.name} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                borderRadius: "8px",
                border: "1px solid #DFE5EE",
                fontSize: "12px",
              }}
              formatter={(value: number, name: string) => [`${value} peserta`, name]}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[32px] font-bold leading-[36px] tracking-[-0.8px] text-brand-navy tabular-nums">
            {total}
          </span>
          <span className="text-[12px] font-medium text-text-secondary">
            Terjadwal
          </span>
        </div>
      </div>

      <ul className="w-full space-y-3.5 text-[14px]">
        {segments.map((seg) => (
          <li key={seg.name} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-2.5 text-text-primary font-medium">
              <span
                className="h-2.5 w-2.5 rounded-[3px] shrink-0"
                style={{ backgroundColor: seg.color }}
              />
              {seg.name}
            </span>
            <span className="font-bold text-brand-navy tabular-nums">
              {seg.value}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

