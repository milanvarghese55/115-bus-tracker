import http from "k6/http";
import { check, sleep } from "k6";

const BASE = __ENV.BASE_URL || "http://127.0.0.1:8080";

export const options = {
  summaryTrendStats: ["avg", "min", "med", "max", "p(90)", "p(95)", "p(99)"],
  scenarios: {
    board: {
      executor: "constant-vus",
      vus: 10,
      duration: "20s",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.05"],
  },
};

export default function () {
  const board = http.get(`${BASE}/engine/api/board?stopId=8310B103381&directionId=1`);
  check(board, { "board 200": (r) => r.status === 200 });
  const dist = http.get(
    `${BASE}/engine/api/distribution?routeId=115&stopId=8310B103381&directionId=1`,
  );
  check(dist, { "distribution 200": (r) => r.status === 200 });
  sleep(0.1);
}
