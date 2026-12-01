"use strict";

const express = require("express");
const { Agent, fetch, interceptors } = require("undici");
const { version } = require("./package.json");
const upstreamDispatcher = new Agent().compose(interceptors.cache());
const app = express();
const port = process.env.PORT || 3000;
const errorFrame = {"frames":[{"text":"ke ahnig","icon":null}]};
const timeoutFrame = {"frames":[{"text":"ke plan","icon":null}]};


const wait_period = 1000 * 60 // 60sec
var last_failed_request = 0;
var failiure_level = 0;

function processData(body, withGraph) {
  const data = JSON.parse(body);
  const { location, temperature, temperature_text } = data.aare;
  const frames = [
    { text: location + " " + temperature.toString() + "°", icon: null },
    { text: temperature_text, icon: 2355 }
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
  const chartData = samples.map(sample =>
    range === 0 ? maxChartValue / 2 : Math.round((sample - min) * maxChartValue / range)
  );

  frames.push({ index: 1, chartData });
  return { frames };
}


app.get("/", (req, res) => {
    if (Date.now() - last_failed_request < wait_period * failiure_level) {
      res.send(timeoutFrame)
    } else {
      fetch(
        "https://aareguru.existenz.ch/v2018/current?city="
        + req.query.city 
        + "&" 
        + `app=xyz.fheld.lametric.aaretemperatur&version=${version}`,
        { dispatcher: upstreamDispatcher })
      .then(async response => {
        if (response.ok) return response.text();
        await response.body?.cancel();
        throw new Error(`Aare.guru returned HTTP ${response.status}`);
      })
      .then((response)=>processData(response,req.query.graph || "false" ))
      .then(response => {
          res.send(response)
          last_failed_request = 0;
          failiure_level = 0;
      })

      .catch(error => {
          failiure_level++;
          last_failed_request = Date.now();
          console.log("Failiure Level is: ", failiure_level);
          console.dir(error, { depth: null });
          res.send(errorFrame)
      })
    }
})

app.listen(port);
