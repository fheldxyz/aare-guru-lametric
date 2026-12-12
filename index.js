"use strict";

const express = require("express");
const { Agent, fetch, interceptors } = require("undici");
const { version } = require("./package.json");

const upstreamDispatcher = new Agent().compose(interceptors.cache());
const app = express();
const port = process.env.PORT || 3000;
const errorFrame = { frames: [{ text: "ke ahnig", icon: null }] };
const timeoutFrame = { frames: [{ text: "ke plan", icon: null }] };

const waitPeriodMs = 60_000;
let lastFailedRequest = 0;
let failureLevel = 0;

function processData(data, withGraph) {
  if (data?.aare?.temperature == null) return errorFrame;

  const { location, temperature, temperature_text: temperatureText } = data.aare;
  const frames = [
    { text: `${location} ${temperature}°`, icon: null },
    { text: temperatureText, icon: 2355 }
  ];

  if (withGraph === "false" || withGraph === "0") return { frames };
  if (withGraph !== "true" && withGraph !== "1") return;

  const history = data.aarepast;
  if (!Array.isArray(history)) return { frames };

  const sampleInterval = 7;
  const maxSamples = 37;
  const maxChartValue = 8;
  const samples = [];
  const end = Math.min(history.length, sampleInterval * maxSamples);

  for (let i = 0; i < end; i += sampleInterval) {
    const reading = history[i]?.temperature;
    if (Number.isFinite(reading)) samples.push(Math.round(100 * reading));
  }
  if (samples.length === 0) return { frames };

  const min = Math.min(...samples);
  const range = Math.max(...samples) - min;
  const chartData = samples.map((sample) =>
    range === 0
      ? maxChartValue / 2
      : Math.round(((sample - min) * maxChartValue) / range)
  );

  frames.push({ index: 1, chartData });
  return { frames };
}

app.get("/", async (req, res) => {
  if (Date.now() - lastFailedRequest < waitPeriodMs * failureLevel) {
    return res.send(timeoutFrame);
  }

  try {
    const url =
      `https://aareguru.existenz.ch/v2018/current?city=${req.query.city}` +
      `&app=xyz.fheld.lametric.aaretemperatur&version=${version}`;
    const response = await fetch(url, { dispatcher: upstreamDispatcher });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Aare.guru returned HTTP ${response.status}`);
    }

    const data = await response.json();
    res.send(processData(data, req.query.graph || "false"));
    lastFailedRequest = 0;
    failureLevel = 0;
  } catch (error) {
    failureLevel++;
    lastFailedRequest = Date.now();
    console.log("Failure level:", failureLevel);
    console.dir(error, { depth: null });
    res.send(errorFrame);
  }
});

app.listen(port);
