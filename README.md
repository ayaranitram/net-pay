# Net Pay

A falling-block puzzle game for geologists and reservoir engineers. Stack gas, oil, water and shale, seal the reservoir, then drill it before the pressure runs out.

**[Play Net Pay](https://ayaranitram.github.io/net-pay/)**

It runs in the browser on computers and phones. There is nothing to install, no account and no tracking. Settings and best scores stay in your own browser.

## How to play

| Key | Action |
|---|---|
| ← → | Move |
| ↑ | Turn clockwise, or switch a well between producer and injector |
| ↓ | Down |
| Space | Drop |
| C | Hold |
| P | Pause |
| M | Sound |

On a phone, use the buttons, or drag to move, tap to turn and flick down to drop.

- **Fluids:** gas over oil over water connects. Any other contact forms a barrier.
- **Shale** seals the reservoir. The barriers dissolve and the fluids sort themselves.
- **Wells** drain the connected blocks at their depth and below, a few with each piece you place. Every well costs $20M.
- **Injectors** speed up production from water below oil, but can trap gas.
- **Faults** move one side of the field, and can break a seal.

**How to play** in the game shows each rule as an animation. **Scenarios** offers three preset fields with a recovery goal: a thin oil rim, a strong aquifer and a faulted field.

The game simplifies real reservoir behaviour. It is not an engineering tool.

## Files

| File | Contents |
|---|---|
| `index.html` | Page, styles and dialogs |
| `rules.js` | Game rules, difficulty levels and scenarios. All the tuning numbers are at the top |
| `field.js` | Drawing and animation |
| `game.js` | Controls, scores, menus and sound |
| `fonts/` | Barlow and Barlow Condensed |
| `tests/` | Rule tests and simulated players |

There is no build step. Open `index.html` in a browser to run the game locally. With Node.js installed, `npm test` runs the tests.

## Licence

Copyright © 2026 Martin Carlos Araya. All rights reserved.

You may play the game free of charge on its [official page](https://ayaranitram.github.io/net-pay/), link to it, and share screenshots and videos with credit. Copying, hosting elsewhere, modifying or selling it needs written permission. This is not an open-source project. See [LICENSE.txt](LICENSE.txt) for the full terms, and [THIRD-PARTY.md](THIRD-PARTY.md) for the fonts.
