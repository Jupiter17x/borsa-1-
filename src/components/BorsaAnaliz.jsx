import React, { useEffect, useMemo, useState } from "react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { format, parseISO } from "date-fns";

// Yardımcı fonksiyonlar
const calcSMA = (data, period, valueKey = "close") => {
  const sma = [];
  for (let i = 0; i < data.length; i++) {
    if (i < period - 1) {
      sma.push(null);
      continue;
    }
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += Number(data[j][valueKey]);
    sma.push(sum / period);
  }
  return sma;
};

const calcEMA = (data, period, valueKey = "close") => {
  const ema = [];
  const k = 2 / (period + 1);
  let prevEma = null;
  for (let i = 0; i < data.length; i++) {
    const price = Number(data[i][valueKey]);
    if (i === 0) {
      prevEma = price;
      ema.push(prevEma);
      continue;
    }
    const current = price * k + prevEma * (1 - k);
    ema.push(current);
    prevEma = current;
  }
  return [null, ...ema.slice(1)];
};

const toCSV = (data) => {
  const headers = Object.keys(data[0] || {});
  const rows = data.map((r) => headers.map((h) => r[h] ?? "").join(","));
  return [headers.join(","), ...rows].join("\n");
};

export default function BorsaAnaliz() {
  const [symbol, setSymbol] = useState("AAPL");
  const [input, setInput] = useState("AAPL");
  const [range, setRange] = useState("1M");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [rawData, setRawData] = useState([]);

  const API_KEY = process.env.REACT_APP_ALPHA_VANTAGE_KEY || "DEMO";

  useEffect(() => {
    fetchData(symbol);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchData = async (sym) => {
    setLoading(true);
    setError(null);
    try {
      const url = `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY_ADJUSTED&symbol=${encodeURIComponent(
        sym
      )}&outputsize=full&apikey=${API_KEY}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Veri çekilemedi: " + res.statusText);
      const json = await res.json();
      if (json.Note || json["Error Message"]) {
        throw new Error(
          json["Error Message"] || json.Note || "API limiti veya hata"
        );
      }
      const ts = json["Time Series (Daily)"];
      if (!ts) throw new Error("Beklenmeyen API cevabı");

      const parsed = Object.keys(ts)
        .map((date) => ({
          date,
          open: Number(ts[date]["1. open"]),
          high: Number(ts[date]["2. high"]),
          low: Number(ts[date]["3. low"]),
          close: Number(ts[date]["4. close"]),
          adjusted_close: Number(ts[date]["5. adjusted close"]),
          volume: Number(ts[date]["6. volume"]),
        }))
        .sort((a, b) => new Date(a.date) - new Date(b.date));

      setRawData(parsed);
    } catch (err) {
      console.error(err);
      setError(err.message);
      setRawData([]);
    } finally {
      setLoading(false);
    }
  };

  const filtered = useMemo(() => {
    if (!rawData.length) return [];
    let startIndex = 0;
    switch (range) {
      case "1D":
        startIndex = Math.max(0, rawData.length - 1);
        break;
      case "5D":
        startIndex = Math.max(0, rawData.length - 5);
        break;
      case "1M":
        startIndex = Math.max(0, rawData.length - 22);
        break;
      case "3M":
        startIndex = Math.max(0, rawData.length - 66);
        break;
      case "1Y":
        startIndex = Math.max(0, rawData.length - 252);
        break;
      default:
        startIndex = Math.max(0, rawData.length - 22);
    }
    const slice = rawData.slice(startIndex);
    return slice.map((r) => ({ ...r, date_iso: r.date }));
  }, [rawData, range]);

  const withIndicators = useMemo(() => {
    if (!filtered.length) return [];
    const sma10 = calcSMA(filtered, 10, "close");
    const sma20 = calcSMA(filtered, 20, "close");
    const ema12 = calcEMA(filtered, 12, "close");

    return filtered.map((d, i) => ({
      ...d,
      sma10: sma10[i] ?? null,
      sma20: sma20[i] ?? null,
      ema12: ema12[i] ?? null,
      date_label: format(parseISO(d.date_iso), "yyyy-MM-dd"),
    }));
  }, [filtered]);

  const stats = useMemo(() => {
    if (!filtered.length) return null;
    const closes = filtered.map((d) => d.close);
    const avg = closes.reduce((s, v) => s + v, 0) / closes.length;
    const variance =
      closes.reduce((s, v) => s + Math.pow(v - avg, 2), 0) / closes.length;
    const volatility = Math.sqrt(variance);
    const high = Math.max(...closes);
    const low = Math.min(...closes);
    const latest = closes[closes.length - 1];
    return { avg, volatility, high, low, latest };
  }, [filtered]);

  const handleSearch = (e) => {
    e.preventDefault();
    setSymbol(input.toUpperCase().trim());
    fetchData(input.toUpperCase().trim());
  };

  const handleDownload = () => {
    if (!withIndicators.length) return;
    const csv = toCSV(
      withIndicators.map((r) => ({
        date: r.date_label,
        open: r.open,
        high: r.high,
        low: r.low,
        close: r.close,
        volume: r.volume,
        sma10: r.sma10 ?? "",
        sma20: r.sma20 ?? "",
        ema12: r.ema12 ?? "",
      }))
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${symbol}_data.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <header className="mb-6">
        <h1 className="text-3xl font-bold mb-1">Borsa Analiz</h1>
        <p className="text-sm text-gray-500">Hisse senedi grafiği ve basit göstergeler</p>
      </header>

      <form onSubmit={handleSearch} className="flex gap-2 mb-4">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="border rounded px-3 py-2 flex-1"
          placeholder="Sembol (örn. AAPL, TSLA, GARAN.IS)"
        />
        <button className="bg-blue-600 text-white px-4 py-2 rounded" type="submit">
          Ara
        </button>
        <select
          value={range}
          onChange={(e) => setRange(e.target.value)}
          className="border rounded px-3 py-2"
        >
          <option value="1D">1D</option>
          <option value="5D">5D</option>
          <option value="1M">1M</option>
          <option value="3M">3M</option>
          <option value="1Y">1Y</option>
        </select>
        <button
          type="button"
          onClick={handleDownload}
          className="bg-green-600 text-white px-4 py-2 rounded"
        >
          CSV İndir
        </button>
      </form>

      {error && (
        <div className="bg-red-100 text-red-800 p-3 rounded mb-4">Hata: {error}</div>
      )}

      <section className="bg-white rounded shadow p-4 mb-4">
        <div className="flex items-center justify-between mb-2">
          <div>
            <h2 className="text-xl font-semibold">{symbol} • Grafik</h2>
            <p className="text-sm text-gray-500">Son veri: {rawData.length ? rawData[rawData.length-1].date : '—'}</p>
          </div>
          <div className="text-right text-sm text-gray-600">
            {loading ? "Veri çekiliyor..." : `Gözlenen gün: ${filtered.length}`}
          </div>
        </div>

        <div style={{ height: 380 }}>
          <ResponsiveContainer>
            <LineChart data={withIndicators} margin={{ top: 10, right: 40, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="date_label" tickFormatter={(d) => d} />
              <YAxis domain={["dataMin", "dataMax"]} />
              <Tooltip
                labelFormatter={(label) => `Tarih: ${label}`}
                formatter={(value, name) => [value, name]}
              />
              <Legend />
              <Line type="monotone" dataKey="close" dot={false} stroke="#2563EB" name="Kapanış" strokeWidth={2} />
              <Line type="monotone" dataKey="sma10" dot={false} stroke="#F59E0B" name="SMA(10)" />
              <Line type="monotone" dataKey="sma20" dot={false} stroke="#10B981" name="SMA(20)" />
              <Line type="monotone" dataKey="ema12" dot={false} stroke="#EF4444" name="EMA(12)" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-white rounded shadow p-4">
          <h3 className="font-semibold mb-2">İstatistik</h3>
          {stats ? (
            <ul className="text-sm text-gray-700 space-y-1">
              <li>Güncel Kapanış: <strong>{stats.latest.toFixed(2)}</strong></li>
              <li>Ortalama: <strong>{stats.avg.toFixed(2)}</strong></li>
              <li>Volatilite (std dev): <strong>{stats.volatility.toFixed(4)}</strong></li>
              <li>En Yüksek: <strong>{stats.high.toFixed(2)}</strong></li>
              <li>En Düşük: <strong>{stats.low.toFixed(2)}</strong></li>
            </ul>
          ) : (
            <p className="text-sm text-gray-500">Veri yok</p>
          )}
        </div>

        <div className="bg-white rounded shadow p-4 md:col-span-2">
          <h3 className="font-semibold mb-2">Ham Veri (son 10 satır)</h3>
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="text-left text-gray-600">
                  <th className="py-2 pr-4">Tarih</th>
                  <th className="py-2 pr-4">Kapanış</th>
                  <th className="py-2 pr-4">Açılış</th>
                  <th className="py-2 pr-4">Yüksek</th>
                  <th className="py-2 pr-4">Düşük</th>
                  <th className="py-2 pr-4">Hacim</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(-10).reverse().map((r) => (
                  <tr key={r.date} className="border-t">
                    <td className="py-2 pr-4">{r.date}</td>
                    <td className="py-2 pr-4">{r.close.toFixed(2)}</td>
                    <td className="py-2 pr-4">{r.open.toFixed(2)}</td>
                    <td className="py-2 pr-4">{r.high.toFixed(2)}</td>
                    <td className="py-2 pr-4">{r.low.toFixed(2)}</td>
                    <td className="py-2 pr-4">{r.volume.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <footer className="text-sm text-gray-500">
        <p>Uyarı: Bu araç eğitim amaçlıdır ve yatırım tavsiyesi değildir. Gerçek işlemler öncesi doğrulama yapınız.</p>
      </footer>
    </div>
  );
}
