import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Bar, Line } from 'react-chartjs-2';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Tooltip,
  Legend,
  Filler
);

export default function TrendChart({ trend, chartType = 'line', seriesFilter = 'both' }) {
  if (!trend || trend.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center rounded-2xl border border-dashed border-sage-300 bg-sage-50 text-sm text-sage-700">
        No daily trend data yet. Upload a CSV or log today&apos;s sales to see your kitchen trend!
      </div>
    );
  }

  const datasets = [];
  if (seriesFilter === 'both' || seriesFilter === 'sold') {
    datasets.push({
      label: 'Portions Sold',
      data: trend.map((t) => t.actual),
      borderColor: '#631729',
      backgroundColor: chartType === 'bar' ? 'rgba(99, 23, 41, 0.85)' : 'rgba(99, 23, 41, 0.12)',
      borderWidth: chartType === 'bar' ? 0 : 2.5,
      borderRadius: chartType === 'bar' ? 6 : 0,
      pointRadius: 3,
      tension: 0.35,
      fill: chartType === 'line',
    });
  }
  if (seriesFilter === 'both' || seriesFilter === 'prepared') {
    datasets.push({
      label: 'Portions Prepared',
      data: trend.map((t) => t.prepared),
      borderColor: '#d97706',
      backgroundColor: chartType === 'bar' ? 'rgba(217, 119, 6, 0.8)' : 'rgba(217, 119, 6, 0.08)',
      borderWidth: chartType === 'bar' ? 0 : 2,
      borderDash: chartType === 'line' ? [6, 4] : [],
      borderRadius: chartType === 'bar' ? 6 : 0,
      pointRadius: 3,
      tension: 0.35,
      fill: false,
    });
  }

  const data = {
    labels: trend.map((t) => t.date.slice(5)),
    datasets,
  };

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'top',
        labels: {
          usePointStyle: true,
          padding: 16,
          color: '#735145',
        },
      },
    },
    scales: {
      y: {
        beginAtZero: true,
        grid: { color: 'rgba(115, 81, 69, 0.12)' },
        ticks: { color: '#735145' },
      },
      x: {
        grid: { display: false },
        ticks: { color: '#735145' },
      },
    },
  };

  return (
    <div className="h-72 w-full">
      {chartType === 'bar' ? <Bar data={data} options={options} /> : <Line data={data} options={options} />}
    </div>
  );
}
