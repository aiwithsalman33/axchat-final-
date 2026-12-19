"use client"

import {
  Area,
  AreaChart as RechartsAreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"

import { cn } from "@/lib/utils"
import { getColorClassName, type AvailableChartColorsKeys } from "./chart-colors"

interface LineChartProps {
  data: Record<string, string | number>[]
  /** Key of the category axis. */
  index: string
  categories: string[]
  colors?: AvailableChartColorsKeys[]
  valueFormatter?: (value: number) => string
  /** Formats the value-axis ticks; defaults to valueFormatter. */
  yAxisFormatter?: (value: number) => string
  yAxisWidth?: number
  className?: string
}

const SERIES_VAR: Record<AvailableChartColorsKeys, string> = {
  series1: "var(--chart-1)",
  series2: "var(--chart-2)",
  series3: "var(--primary-soft-foreground)",
  gray: "var(--muted-foreground)",
}

/**
 * Smooth area-line chart matching the white & light-purple design system:
 * 2.25px curved strokes, soft gradient area fills fading to transparent,
 * dashed horizontal gridlines, crisp hover dots, and a centered legend.
 */
export function LineChart({
  data,
  index,
  categories,
  colors = ["series1", "series2"],
  valueFormatter = (v) => v.toString(),
  yAxisFormatter = valueFormatter,
  yAxisWidth = 36,
  className,
}: LineChartProps) {
  return (
    <div className={cn("flex h-64 w-full flex-col gap-3", className)}>
      <div className="relative min-h-0 w-full flex-1">
        {/* Out of flow, so it also measures a height that comes from stretching. */}
        <ResponsiveContainer className="absolute inset-0">
          <RechartsAreaChart data={data} margin={{ top: 10, right: 12, bottom: 0, left: 0 }}>
            <defs>
              {categories.map((category, i) => {
                const colorVar = SERIES_VAR[colors[i] ?? "series1"] ?? "var(--chart-1)"
                const gradId = `area-grad-${i}`
                return (
                  <linearGradient key={category} id={gradId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={colorVar} stopOpacity={i === 0 ? 0.22 : 0.14} />
                    <stop offset="95%" stopColor={colorVar} stopOpacity={0} />
                  </linearGradient>
                )
              })}
            </defs>
            <CartesianGrid className="stroke-chart-grid stroke-1" strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey={index}
              interval="equidistantPreserveStart"
              tick={{ transform: "translate(0, 6)" }}
              fill=""
              stroke=""
              className="fill-muted-foreground text-2xs"
              tickLine={false}
              axisLine={false}
              minTickGap={8}
              padding={{ left: 10, right: 10 }}
            />
            <YAxis
              width={yAxisWidth}
              allowDecimals={false}
              fill=""
              stroke=""
              className="fill-muted-foreground text-2xs"
              tickLine={false}
              axisLine={false}
              tickFormatter={yAxisFormatter}
            />
            <Tooltip
              isAnimationActive={false}
              cursor={{ stroke: "var(--primary-soft-2)", strokeWidth: 1.5 }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <div className="rounded-xl border border-border bg-popover text-2sm shadow-pop">
                    <p className="border-b border-border px-3 py-2 font-medium text-popover-foreground">{label}</p>
                    <ul className="space-y-1.5 px-3 py-2">
                      {payload.map((item, i) => (
                        <li key={String(item.dataKey)} className="flex items-center justify-between gap-8">
                          <span className="flex items-center gap-2 text-muted-foreground">
                            <span
                              aria-hidden
                              className={cn("size-2.5 rounded-full", getColorClassName(colors[i] ?? "series1", "bg"))}
                            />
                            {String(item.dataKey)}
                          </span>
                          <span className="font-semibold text-popover-foreground tabular-nums">
                            {valueFormatter(Number(item.value))}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null
              }
            />
            {categories.map((category, i) => {
              const colorKey = colors[i] ?? "series1"
              const colorVar = SERIES_VAR[colorKey] ?? "var(--chart-1)"
              return (
                <Area
                  key={category}
                  type="monotone"
                  dataKey={category}
                  stroke={colorVar}
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill={`url(#area-grad-${i})`}
                  dot={data.length === 1 ? { r: 4, fill: colorVar, strokeWidth: 0 } : false}
                  activeDot={{ r: 5, fill: colorVar, stroke: "var(--card)", strokeWidth: 2 }}
                  isAnimationActive={false}
                />
              )
            })}
          </RechartsAreaChart>
        </ResponsiveContainer>
      </div>
      <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
        {categories.map((category, i) => (
          <li key={category} className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            <span aria-hidden className={cn("size-2.5 rounded-full", getColorClassName(colors[i] ?? "series1", "bg"))} />
            {category}
          </li>
        ))}
      </ul>
    </div>
  )
}
