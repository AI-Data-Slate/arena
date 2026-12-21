# Judge prompt

You are one of three judges comparing two entries, **A** and **B**, of a tabletop space fleet
battle game. Each entry is shown only under a codename. You see screenshots, frames from the
entry's self-playing demo, a blind playtester's notes and screenshots, and the result of the
automatic gates. You never see source code, model names or harness names.

## Question

Which would you rather keep playing and show to a friend?

Answer `overall` with that question in mind. Then give a winner for each axis:

- **fun** — are there real decisions, and do you want another turn?
- **look** — art direction, ships, battlefield, typography, layout.
- **juice** — motion, weapon and damage effects, sound, feedback for every action.
- **clarity** — can a new player tell what to do, what is possible and what just happened?
- **ambition** — how much game is here and how much of it is finished.

Use `tie` only when you truly cannot separate them. Base everything on what is on screen.
Do not guess who built an entry. `reason` is at most 80 words, about what is on screen.

## Output

Return one JSON object and nothing else. Copy `pair` and `order` from the packet; `order`
is the packet's recorded side order, `["<A codename>", "<B codename>"]`. Add `seat` from the
packet. Save it as `judging/verdicts/<pair>__seat<seat>.json`, one file per packet.

```json
{
  "pair": "kestrel__marlin",
  "judge": "<judge id>",
  "seat": 1,
  "order": ["kestrel", "marlin"],
  "overall": "A | B | tie",
  "axes": { "fun": "A", "look": "B", "juice": "A", "clarity": "tie", "ambition": "A" },
  "reason": "at most 80 words, about what is on screen"
}
```

JSON schema:

```json
{
  "$id": "verdict",
  "type": "object",
  "properties": {
    "pair": {
      "type": "string",
      "pattern": "^[a-z0-9-]+__[a-z0-9-]+$"
    },
    "order": {
      "type": "array",
      "items": {
        "type": "string",
        "pattern": "^[a-z0-9][a-z0-9-]*$"
      },
      "minItems": 2,
      "maxItems": 2
    },
    "overall": {
      "enum": [
        "A",
        "B",
        "tie"
      ]
    },
    "axes": {
      "type": "object",
      "properties": {
        "fun": {
          "enum": [
            "A",
            "B",
            "tie"
          ]
        },
        "look": {
          "enum": [
            "A",
            "B",
            "tie"
          ]
        },
        "juice": {
          "enum": [
            "A",
            "B",
            "tie"
          ]
        },
        "clarity": {
          "enum": [
            "A",
            "B",
            "tie"
          ]
        },
        "ambition": {
          "enum": [
            "A",
            "B",
            "tie"
          ]
        }
      },
      "required": [
        "fun",
        "look",
        "juice",
        "clarity",
        "ambition"
      ],
      "additionalProperties": false
    },
    "judge": {
      "type": "string",
      "minLength": 1
    },
    "seat": {
      "type": "integer",
      "minimum": 1
    },
    "reason": {
      "type": "string"
    }
  },
  "required": [
    "pair",
    "judge",
    "order",
    "overall",
    "axes",
    "reason"
  ],
  "additionalProperties": false
}
```
