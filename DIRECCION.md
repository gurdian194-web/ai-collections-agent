# Cedar & Oak Collections — Design direction (redesign)

## Concept: "Bring it home"
Every unpaid dollar is somewhere on the way back. 60+ days is the farthest point, Current is close, Collected is home.
The desk shows money travelling home, and the agent is the thing that moves it.

- **Signature visualization: the Runway.** One wide glowing track split by aging bucket (60+ → 31–60 → 1–30 → Current),
  each segment sized by its dollars and coloured from hot coral to cool mint. Light pulses run along the track toward a
  "Collected" node that glows mint. Under it, each bucket's total counts up.
- **Hero number:** Outstanding, large, over a soft mint halo (radial glow behind the number, not behind body text).
- **Collected ring:** collected this month / (collected + outstanding) fills as an arc next to the hero.
- **Invoices:** rows carry a small "days late" pill coloured by bucket and a paid-progress bar.
- **Invoice drawer:** payment progress, reminder timeline as a vertical track with dots, reply classifier with sample pills.

## Style
Named direction: **dark fintech monochrome + data as design** (one hue family, mint, with a heat ramp only for age).
Different from Vouch (light, gold/sky, top tabs): here a dark canvas, a slim left rail, mint glow.

## Palette (dark only, on purpose)
| Token | Value | Use |
|---|---|---|
| bg | #07100D | canvas, with a faint mint radial glow top-left |
| surface | #0C1714 / #112019 | cards |
| line | rgba(170,255,215,.08) | hairlines |
| text / muted | #E7F2EC / #81998F | |
| mint | #3EE6A8 | current, collected, primary accent |
| amber | #FFB547 | 1–30 days |
| coral | #FF7A59 | 31–60 days |
| red | #FF4D6D | 60+ days, disputes |
| blue | #7CB8FF | promised |

## Type
Display numbers: **Sora** 600 (tight tracking, tabular). UI: **Manrope** 500–700. Sentence-case labels, no uppercase mono.

## Shape & density
Radius 12px on buttons, inputs, cards, drawer. Pills for status and day counts. Buttons 42px; primary = solid mint on
dark text, secondary = translucent surface with hairline.

## Motion score
| Where | Device | Why |
|---|---|---|
| Load | Rail items and header fade up; cards stagger in (rise + scale .99) | perceived speed |
| Hero | Outstanding counts up; halo breathes once; ring arc draws | the main number has weight |
| Runway (signature) | Segments grow from left in sequence, then light pulses travel toward "Collected" | money coming home |
| Rows | Hover lift with a mint edge; paid bars fill | feedback |
| Drawer | Slides in with spring; timeline dots appear in sequence; payment bar fills | continuity |
| Buttons | Hover lift + glow on primary, press .97 | feels expensive |
All transform/opacity; pulses and halo off under `prefers-reduced-motion`.

## Rules kept
No API, Worker, wrangler or migration changes. Same requests and payloads. Custom SVG icons, no emojis, no gradients
behind text blocks (the halo sits behind a single number).

## References
Mercury (dark finance that feels expensive), Stripe (data motion polish), Linear (finish level only). From the library:
Linear (Nivel Linear). Patterns only, no layouts copied.
