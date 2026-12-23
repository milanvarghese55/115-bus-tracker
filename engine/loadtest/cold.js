import http from "k6/http";
import { check } from "k6";

const BASE = __ENV.BASE_URL || "http://127.0.0.1:8080";

export const options = {
  summaryTrendStats: ["avg", "min", "med", "max", "p(90)", "p(95)", "p(99)"],
  scenarios: {
    cold: {
      executor: "constant-vus",
      vus: 5,
      duration: "15s",
    },
  },
};

export default function () {
  const hour = Math.floor(Math.random() * 168);
  const dist = http.get(
    `${BASE}/engine/api/distribution?routeId=115&stopId=8310B103381&directionId=1&hourOfWeek=${hour}`,
  );
  check(dist, { "distribution 200": (r) => r.status === 200 });
}
