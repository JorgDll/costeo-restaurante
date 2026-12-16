import type { DashboardSalesDayDto } from "@costeo/shared";
import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from "chart.js";
import { Bar, Doughnut } from "react-chartjs-2";
import { formatMoney } from "../../lib/format";

ChartJS.register(ArcElement, BarElement, CategoryScale, LinearScale, Tooltip, Legend);

/**
 * Colores de las gráficas: los mismos tonos de `styles/tokens.css`, en hex porque
 * el canvas de Chart.js no lee variables CSS. Cada serie se distingue también por
 * posición y por la tabla de datos que acompaña a la gráfica (no solo por color).
 */
const INK = "#3a342c";
const GRID = "#e4dfd5";
const ACCENT = "#b3541e";
const OK = "#3f8f5b";
const SLATE = "#7a8a99";
const SAND = "#c9b48a";

const MONEY_AXIS = {
  beginAtZero: true,
  grid: { color: GRID },
  ticks: { color: INK, callback: (value: string | number) => formatMoney(value) },
};

export interface CostSlice {
  label: string;
  amount: string;
}

/** Costo operativo del mes: cuánto pesa cada componente. */
export function CostDoughnut({ slices, label }: { slices: CostSlice[]; label: string }) {
  return (
    <div className="chart chart--doughnut">
      <Doughnut
        role="img"
        aria-label={label}
        data={{
          labels: slices.map((slice) => slice.label),
          datasets: [
            {
              data: slices.map((slice) => Number(slice.amount)),
              backgroundColor: [ACCENT, SLATE, SAND],
              borderColor: "#ffffff",
              borderWidth: 2,
            },
          ],
        }}
        options={{
          maintainAspectRatio: false,
          cutout: "62%",
          plugins: {
            legend: { position: "bottom", labels: { color: INK, usePointStyle: true } },
            tooltip: {
              callbacks: { label: (item) => ` ${item.label}: ${formatMoney(item.parsed)}` },
            },
          },
        }}
      />
    </div>
  );
}

/** Ventas y ganancia de cada día del mes. */
export function SalesBars({ days, label }: { days: DashboardSalesDayDto[]; label: string }) {
  return (
    <div className="chart chart--bars">
      <Bar
        role="img"
        aria-label={label}
        data={{
          labels: days.map((day) => day.day.slice(8)),
          datasets: [
            {
              label: "Ventas sin impuesto",
              data: days.map((day) => Number(day.revenue)),
              backgroundColor: SLATE,
              borderRadius: 3,
            },
            {
              label: "Ganancia",
              data: days.map((day) => Number(day.profit)),
              backgroundColor: OK,
              borderRadius: 3,
            },
          ],
        }}
        options={{
          maintainAspectRatio: false,
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: INK },
              title: { display: true, text: "Día del mes", color: INK },
            },
            y: MONEY_AXIS,
          },
          plugins: {
            legend: { position: "bottom", labels: { color: INK, usePointStyle: true } },
            tooltip: {
              callbacks: {
                label: (item) => ` ${item.dataset.label}: ${formatMoney(item.parsed.y ?? 0)}`,
              },
            },
          },
        }}
      />
    </div>
  );
}
