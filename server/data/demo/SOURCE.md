# Demo data

Trimmed from the National Transport Authority static feed
`GTFS_Realtime.zip` (the file published for use with the GTFS-Realtime API)
on 9 December 2026.

|               |                                                                 |
| ------------- | --------------------------------------------------------------- |
| Publisher     | National Transport Authority                                    |
| Feed version  | `7B6CCD2E-5373-4073-B9D5-5B24CFA4B703`                          |
| Service dates | 8 December 2026 – 8 December 2027                               |
| Routes kept   | 115, 115C, 115X (Bus Éireann)                                   |
| Licence       | [Creative Commons Attribution 4.0](https://data.gov.ie/licence) |

Shapes are downsampled so the bundle stays small. `realtime-snapshot.json` is a
sample GTFS-Realtime message for the Enfield stop on the morning of 9 December 2026. Demo mode copies its delays, cancellation and skipped stop onto the next
departures, so the board still shows those states after that morning.

This project is not affiliated with the NTA, Transport for Ireland, or Bus Éireann.

Refresh the files from a newly downloaded zip:

```bash
npm run trim-gtfs -- /path/to/GTFS_Realtime.zip
npx tsx scripts/write-demo-snapshot.ts
```
