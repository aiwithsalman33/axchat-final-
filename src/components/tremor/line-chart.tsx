"use client"

import {
  CartesianGrid,
  Line,
  LineChart as RechartsLineChart,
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
  yAxisWidth?: number
  className?: string
}

/**
 * Line chart in the same style as BarChart: 2px lines in the app's series
 * colours, faint horizontal grid, 11px muted axis labels, legend below.
 * The lines don't animate. Give it a height through `className`.
 */
export function LineChart({
  data,
  index,
  categories,
  colors = ["series1", "series2"],
  valueFormatter = (v) => v.toString(),
  yAxisWidth = 36,
  className,
}: LineChartProps) {
  return (
    <div className={cn("flex h-60 w-full flex-col gap-3", className)}>
      <div className="relative min-h-0 w-full flex-1">
        {/* Out of flow, so it also measures a height that comes from stretching. */}
        <ResponsiveContainer className="absolute inset-0">
          <RechartsLineChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid className="stroke-chart-grid stroke-1" vertical={false} />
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
              padding={{ left: 8, right: 8 }}
            />
            <YAxis
              width={yAxisWidth}
              allowDecimals={false}
              fill=""
              stroke=""
              className="fill-muted-foreground text-2xs"
              tickLine={false}
              axisLine={false}
              tickFormatter={valueFormatter}
            />
            <Tooltip
              isAnimationActive={false}
              cursor={{ stroke: "var(--border)", strokeWidth: 1 }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <div className="rounded-lg border border-border bg-popover text-2sm shadow-pop">
                    <p className="border-b border-border px-3 py-2 font-medium text-popover-foreground">{label}</p>
                    <ul className="space-y-1 px-3 py-2">
                      {payload.map((item, i) => (
                        <li key={String(item.dataKey)} className="flex items-center justify-between gap-8">
                          <span className="flex items-center gap-2 text-muted-foreground">
                            <span
                              aria-hidden
                              className={cn("size-2 rounded-full", getColorClassName(colors[i] ?? "series1", "bg"))}
                            />
                            {String(item.dataKey)}
                          </span>
                          <span className="font-medium text-popover-foreground tabular-nums">
                            {valueFormatter(Number(item.value))}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null
              }
            />
            {categories.map((category, i) => (
              <Line
                key={category}
                type="linear"
                dataKey={category}
                className={getColorClassName(colors[i] ?? "series1", "stroke")}
                stroke=""
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                // A single point has no line to draw, so show the dot.
                dot={data.length === 1}
                activeDot={{ r: 4, strokeWidth: 0, className: getColorClassName(colors[i] ?? "series1", "fill") }}
                isAnimationActive={false}
              />
            ))}
          </RechartsLineChart>
        </ResponsiveContainer>
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {categories.map((category, i) => (
          <li key={category} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span aria-hidden className={cn("size-2 rounded-full", getColorClassName(colors[i] ?? "series1", "bg"))} />
            {category}
          </li>
        ))}
      </ul>
    </div>
  )
}
