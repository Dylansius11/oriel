# Oriel art prompts (ChatGPT Images, one-shot)

> Owner: Dylan (generates). Written by the lead, 2026-12-19. Replaces the earlier four-concept pack, which the founder rejected. Direction: "Renaissance Ledger" (`docs/screens/design-tokens.md`), painted Renaissance cut-outs on a quiet paper page, from the founder's reference video. Generator family: `gpt-image`. Where each image is used: `docs/screens/landing.md` and `docs/screens/app.md`.

## How to run this

1. **Start with A01 in a fresh chat.** It sets the painting style for everything. Generate 2 to 4 tries, keep the best one.
2. For every other asset, stay in the same chat (or attach your kept A01 file) and start the prompt with the line already written at its top: "Image 1 is the style reference". That keeps brushwork, light and colour consistent across the set.
3. **Cut-outs** (marked *transparent*): ask for PNG with a transparent background. If the tool returns a white background, reply: "Same image, transparent background, PNG. Change nothing else."
4. Save with the exact filename into `apps/web/public/art/`. The app already reserves the space for each file, so the page updates the moment a file appears; nothing else to do.
5. If one detail is wrong, fix one thing at a time and end with "Change nothing else."

Hands, faces, drapery and coins must look painted, not photographed and not 3D-rendered. That single rule is what separates this from AI slop.

## Style anchor (already inside each prompt)

Italian High Renaissance oil painting, early 16th century Roman workshop: visible brushwork, soft sfumato modelling, warm umber underpainting showing through thin glazes, fine craquelure, subtle canvas weave. Light from the upper left, warm and soft. Palette: warm flesh tones, oxblood red #5A1F22, deep cobalt #123C7A, ochre, ivory, burnished gold #C09A45 with pale highlights #F6EBC8. Anatomically correct hands with five fingers, natural knuckles and nails. No text, no watermark, no signature, no modern logo.

## Assets

| Id | File | Size | Bg | Used in |
| --- | --- | --- | --- | --- |
| A01 | `hero-arm-left.png` | 1536x1024 | transparent | Hero, left |
| A02 | `hero-arm-right.png` | 1536x1024 | transparent | Hero, right |
| A03 | `coin-face.png` | 1024x1024 | transparent | Hero coins, keystone, stats |
| A04 | `coin-edge.png` | 1024x1024 | transparent | Hero coin spin |
| A05 | `og-card.png` | 1536x1024 | opaque | Social preview |
| A06 | `landscape-valley.png` | 1536x1024 | opaque | S2 reveal, S4 card |
| A07 | `landscape-coast.png` | 1536x1024 | opaque | S4 card, app plates |
| A08 | `scholar-tablet.png` | 1024x1536 | transparent | S5 statement |
| A09 | `obj-signet.png` | 1024x1024 | transparent | Pillar I |
| A10 | `obj-key.png` | 1024x1024 | transparent | Pillar II |
| A11 | `obj-scales.png` | 1024x1024 | transparent | Pillar III |
| A12 | `obj-seal.png` | 1024x1024 | transparent | Pillar IV |
| A13 | `coins-capital.png` | 1024x1536 | transparent | S7 numbers |
| A14 | `hand-clouds.png` | 1024x1536 | opaque | S8 proof |
| A15 | `keystone-hand.png` | 1024x1536 | transparent | S9 CTA |
| A16 | `arch-blocks.png` | 1536x1024 | transparent | S9 CTA |
| A17 | `plate-vault.png` | 1536x1024 | opaque | App empty states, Connect sheet header |
| A18 | `bell-jar.png` | 1024x1024 | transparent | App "no position" state |

### A01 `hero-arm-left.png`

```text
Generate an image, 1536x1024, PNG with a transparent background.

A single painted human forearm and hand reaching in from the far left edge of the frame toward the centre, as if from a Renaissance fresco. The arm is wrapped to the elbow in heavy oxblood red silk drapery (#5A1F22) with deep folds and an ochre-gold lining catching the light. The hand is relaxed and elegant, palm turned slightly up, holding a modern unbranded black smartphone between thumb and fingers, the phone tilted about 20 degrees toward the viewer with a plain dark glass screen and a thin bevelled edge reflecting warm light.

Composition: the arm enters from the left edge at mid height and ends a little left of centre; the right 55 percent of the frame is empty and transparent. Only one arm, no body, no face.

Style: Italian High Renaissance oil painting, early 16th century Roman workshop, visible brushwork, soft sfumato modelling of the skin, warm umber underpainting, fine craquelure, subtle canvas texture. Light from the upper left. The phone is painted in the same oil technique as the arm so it belongs to the painting. Anatomically correct hand with five fingers, natural knuckles and nails.

Clean cut-out edges, no cast shadow outside the subject, no text, no logo, no watermark, no signature.
```

### A02 `hero-arm-right.png`

```text
Image 1 is the style reference. Generate an image, 1536x1024, PNG with a transparent background.

The mirror partner of image 1: a single painted forearm and hand reaching in from the far right edge toward the centre. The arm is wrapped to the elbow in deep cobalt blue silk drapery (#123C7A) with an ivory linen cuff. The hand holds a modern unbranded black smartphone, screen tilted about 20 degrees toward the viewer, fingers gently releasing it, as if sending something across to the other hand.

Composition: the arm enters from the right edge slightly above mid height and ends a little right of centre; the left 55 percent of the frame is transparent. Only one arm, no body, no face.

Same painting style, brushwork, sfumato, light from the upper left and colour temperature as image 1. Anatomically correct hand with five fingers. Clean cut-out edges, no cast shadow outside the subject, no text, no logo, no watermark.
```

### A03 `coin-face.png`

Attach the Oriel mark (`apps/web/public/brand/oriel-mark.svg` exported as PNG, or the founder's mark image) as image 2.

```text
Image 1 is the style reference. Image 2 is the mark to engrave. Generate an image, 1024x1024, PNG with a transparent background.

One ancient gold coin, seen from the front and very slightly tilted (about 12 degrees) so its thick milled edge shows at the bottom. The coin face carries the dot-spiral mark from image 2 struck in low relief at its centre, every dot a slightly domed bead, surrounded by a fine laurel wreath border and a thin beaded rim. Burnished satin gold (#C09A45) with pale highlights (#F6EBC8) on the raised relief and darker antique gold in the recesses, a little wear on the high points, not mirror-shiny.

Painted in the same Renaissance oil technique as image 1: the gold is rendered with brushwork and glazes, light from the upper left. The coin fills about 80 percent of the frame, centred. No letters, no numbers, no currency symbol. Clean cut-out edge, no shadow, no watermark.
```

### A04 `coin-edge.png`

```text
Image 1 is the coin to keep identical. Generate an image, 1024x1024, PNG with a transparent background.

The same gold coin as image 1, rotated so it is seen almost edge-on (about 80 degrees from the front), showing the thick milled edge as a vertical band and a thin sliver of the struck face. Same gold, same wear, same painted oil technique, light from the upper left. Centred, filling about 80 percent of the frame height. No text, no shadow, no watermark.
```

### A05 `og-card.png`

```text
Image 1 and image 2 are the style and subject references. Generate an image, 1536x1024, opaque.

A warm off-white paper background (#F2F0EB) with very fine paper grain. The painted left arm in oxblood drapery from image 1 enters from the left edge, the painted right arm in cobalt drapery enters from the right edge, each holding a dark unbranded phone. Between them, five gold coins with a dot-spiral emblem float in a gentle arc from right to left. The centre third is calm empty paper for a headline that will be added later. Same Renaissance oil technique, light from the upper left. No text, no watermark.
```

### A06 `landscape-valley.png`

```text
Image 1 is the style reference. Generate an image, 1536x1024.

An epic classical landscape painting in the tradition of 17th to 19th century Arcadian and Romantic landscape painters: a vast green river valley seen from a high terrace at golden hour. On the far left, the tall fluted columns of a white marble temple colonnade rise out of frame. Below, terraces of a Roman city with arches, stairs and tiny robed figures step down toward a winding blue river and lakes. Mountains fade into warm haze; the sky is deep blue with towering cumulus clouds lit gold from the setting sun on the right.

Rich, layered aerial perspective, crisp detail in the foreground, soft atmospheric depth behind. The centre and right sky are calm enough to place a card over. Oil on canvas, visible brushwork, subtle craquelure. No text, no watermark, no modern objects.
```

### A07 `landscape-coast.png`

```text
Image 1 is the style reference. Generate an image, 1536x1024.

A serene Mediterranean coast at dawn painted as a classical oil landscape: a still silver-blue bay, a distant headland with cypress trees and a small round temple, and in the right foreground the weathered travertine blocks and one broken Ionic column of an ancient ruin, with wild olive branches. Soft pink and gold morning light from the upper left, pale sky with long thin clouds. Calm and spacious, with a large quiet area of sky and water in the left two thirds. Oil on canvas, visible brushwork, fine craquelure. No people, no text, no watermark.
```

### A08 `scholar-tablet.png`

```text
Image 1 is the style reference. Generate an image, 1024x1536, PNG with a transparent background.

A young Roman scholar seen from behind and slightly to the side, over the shoulder, head bowed in concentration, short dark curls with a thin gold laurel band. He wears an ivory linen tunic and a deep oxblood mantle draped over one shoulder. In his hands, held low in front of him, a slim modern unbranded tablet whose dark screen glows faintly warm on his cheek and fingers. Half figure, from the waist up.

Same Renaissance oil technique as image 1: sfumato skin, heavy drapery folds, light from the upper left, warm umber shadows. Correct anatomy, five fingers per visible hand, the face mostly turned away. Clean cut-out edges, no shadow outside the figure, no text, no logo, no watermark.
```

### A09 to A12 gilded objects

Run these four one after another in the same chat so they match. Each is a single gilded object, presented like a museum piece.

```text
Image 1 is the style reference. Generate an image, 1024x1024, PNG with a transparent background.

A single antique gilded signet ring lying on its side at a three-quarter angle, the oval bezel engraved with a small dot-spiral emblem in intaglio, a carved band with a fine laurel pattern. Burnished satin gold (#C09A45) with pale highlights (#F6EBC8), soft wear, painted in the same Renaissance oil technique as image 1 with light from the upper left. The object is centred and fills about 65 percent of the frame. Clean cut-out edges, no shadow, no text, no watermark.
```

```text
Image 1 is the style reference. Generate an image, 1024x1024, PNG with a transparent background.

A single ornate antique gilded key, standing diagonally from lower left to upper right, a bow shaped like a round Roman arch filled with small domed dots arranged in a spiral, a long shaft with fine ring mouldings, an intricate bit. Burnished satin gold with pale highlights, slight wear, painted in the same Renaissance oil technique as image 1, light from the upper left. Centred, about 70 percent of the frame. Clean cut-out edges, no shadow, no text, no watermark.
```

```text
Image 1 is the style reference. Generate an image, 1024x1024, PNG with a transparent background.

A single small antique gilded balance scale in perfect equilibrium: a slender fluted column on a round stepped base, a straight beam, two shallow pans on fine chains. One pan holds a small stack of gold coins, the other a tiny folded certificate tied with an oxblood ribbon. Burnished satin gold with pale highlights, painted in the same Renaissance oil technique as image 1, light from the upper left. Centred, about 70 percent of the frame. Clean cut-out edges, no shadow, no text, no watermark.
```

```text
Image 1 is the style reference. Generate an image, 1024x1024, PNG with a transparent background.

A single rolled parchment document closed with a large deep oxblood wax seal (#5A1F22) pressed with a dot-spiral emblem, a short gold silk ribbon running under the seal, the seal edge slightly irregular and glossy. The parchment is ivory with soft shadows in its curl. Painted in the same Renaissance oil technique as image 1, light from the upper left. Centred at a gentle diagonal, about 70 percent of the frame. Clean cut-out edges, no shadow, no text, no writing on the parchment, no watermark.
```

### A13 `coins-capital.png`

```text
Image 1 is the style reference. Generate an image, 1024x1536, PNG with a transparent background.

The top of a weathered white marble Ionic column, cut off at mid shaft at the bottom of the frame, with crisp volutes and egg-and-dart carving. Resting on the abacus, a single large gold coin with a dot-spiral emblem stands upright, slightly turned, with three more coins stacked flat beside it. Marble with soft veining and small chips, burnished satin gold. Painted in the same Renaissance oil technique as image 1, light from the upper left. Centred, filling about 85 percent of the frame height. Clean cut-out edges, no shadow, no text, no watermark.
```

### A14 `hand-clouds.png`

```text
Image 1 is the style reference. Generate an image, 1024x1536.

A surreal Renaissance painting: a soft blue sky full of luminous billowing clouds tinged peach and gold. From the clouds on the right emerges a single elegant hand and forearm in ivory linen drapery, holding out a rolled parchment closed with a deep oxblood wax seal and a gold ribbon, offering it toward the viewer. Divine soft light from above, gentle rays through the clouds. Same oil technique as image 1, visible brushwork, fine craquelure. Correct anatomy with five fingers. No text, no watermark.
```

### A15 `keystone-hand.png`

```text
Image 1 is the style reference. Generate an image, 1024x1536, PNG with a transparent background.

A painted forearm and hand coming down from the top edge of the frame, wrapped in oxblood silk drapery with an ochre lining. Between thumb and fingertips the hand holds a wedge-shaped keystone made of solid burnished gold, the front face struck with a dot-spiral emblem in low relief, the keystone tapering downward like the top stone of a Roman arch. The hand is lowering it carefully, precise and calm. Same Renaissance oil technique as image 1, light from the upper left. Only one arm. Correct anatomy with five fingers. Clean cut-out edges, no shadow, no text, no watermark.
```

### A16 `arch-blocks.png`

```text
Image 1 is the style reference. Generate an image, 1536x1024, PNG with a transparent background.

A small Roman arch built from large honey-coloured travertine blocks, standing on a low stepped platform of the same stone, with a few loose stacked blocks and broken pieces on both sides rising like steps. The arch is complete except for its top centre stone: a clear wedge-shaped gap where the keystone belongs. Porous travertine texture, chipped edges, warm sunlight from the upper left, soft shadows inside the arch. Painted in the same Renaissance oil technique as image 1. The arch sits in the right two thirds of the frame. Clean cut-out edges, no ground shadow, no text, no watermark.
```

### A17 `plate-vault.png`

```text
Image 1 is the style reference. Generate an image, 1536x1024.

The quiet interior of a Roman treasury at dawn, painted in oil: a coffered barrel vault, travertine walls with niches, a long marble table with a closed gilded chest and neatly stacked ledgers, one tall arched window (an oriel bay) on the left letting in a soft beam of warm light with floating dust. Calm, orderly, nobody present. Palette ivory, travertine, umber, with small touches of gold and oxblood. Large calm area in the centre for interface overlays. Visible brushwork, fine craquelure. No text, no watermark.
```

### A18 `bell-jar.png`

```text
Image 1 is the style reference. Generate an image, 1024x1024, PNG with a transparent background.

A small white marble Ionic column fragment displayed under a tall clear glass bell jar on a round gilded base. Reflections on the glass are soft and painterly, the marble has delicate veining, light from the upper left. Painted in the same Renaissance oil technique as image 1. Centred, about 75 percent of the frame. Clean cut-out edges, no shadow, no text, no watermark.
```

## Quick fixes (one change at a time)

- Looks 3D or photographic: "Repaint it as a true oil painting with visible brushstrokes, thin glazes and fine craquelure. Change nothing else."
- Gold too yellow or plastic: "Make the gold a deeper burnished satin gold with darker recesses and soft wear. Change nothing else."
- Hand wrong: "Fix the hand to correct anatomy with five natural fingers. Keep pose, drapery, light and composition."
- Background not transparent: "Same image, transparent background, PNG. Change nothing else."
- Too busy: "Remove secondary details and keep more empty space. Change nothing else."

## Rules

- No brand names, trademarks, real people or real currency symbols in any prompt or image.
- Candidates stay on your machine; only the chosen file per id goes into `apps/web/public/art/`.
