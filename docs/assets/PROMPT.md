# Oriel image prompts: hero stills, plates, mark and textures

> Owner: Dylan (generates the images). Written by the lead on 2026-12-19. Generator family: `gpt-image` (ChatGPT Images). Status: **draft for Dylan's pick**; nothing here is final until a concept is chosen (D-14).
> Labels: **[V]** verified, **[I]** inference or design choice, **[U]** unknown.

## 0. What this file is and how to use it

Dylan generates the pictures; this file holds copy-ready prompts. The goal is a still that makes a reviewer stop: a full hero page (navbar included) that becomes the visual north star, plus a clean, text-free art plate in the same style that ships in the product.

**Why two prompts per concept.** Image models write short text well and long text badly. So:
- **Prompt A (hero page still)** shows the whole above-the-fold page with navbar, headline, buttons and one product card. It is the design target. Its small text may contain typos; that is fine, because the real page is built in HTML and only the art is reused.
- **Prompt B (art plate)** is the same scene with no text and no UI. It becomes the real hero background, social card and texture source.

**Flow that gives the best result**
1. Open a new chat for each concept. Paste Prompt A. Say nothing else. Set quality high if the tool offers it.
2. Generate 3 to 4 variations. Keep the strongest. Fix with one change at a time (see section 7).
3. In the same chat, attach the kept image and paste Prompt B with the line "Image 1 is the style and composition reference."
4. Save files with the exact names in section 8. Do not commit candidates; our repo only receives the chosen set.
5. Tell the lead the concept number and what you liked. The lead writes the contract pack (tokens, screen specs) from the pick.

**Sizes.** Landscape 1536x1024 for A and B. Portrait 1024x1536 for mobile crops. Square 1024x1024 for marks and textures. Multiples of 16, ratio between 1:3 and 3:1.

## 1. Shared design DNA

### 1.1 The idea behind every concept [I]

Oriel keeps fund shares in the holder's own account. The account itself refuses any transfer of pledged shares, and the holder can still borrow dollars against them in one signature [V, `docs/prd.md` section 3]. The shares are yield-bearing fund shares and never leave, so the holder keeps the fund's own yield while borrowing [I; the fund's yield belongs to the issuer's product, not to Oriel].

Visual metaphor: **ownership stays rooted; capital moves.** Stone that does not move, gold that flows. "Oriel" is also an architectural bay window, which gives us a second motif: a window, an arch, an opening that looks outward from a protected room.

### 1.2 The Oriel Gilt palette (the premium gold) [I]

Gold is never flat yellow. It is **brushed satin gold with a warm reddish depth**, paired with deep neutrals so it reads as old money, not as a casino.

| Role | Name | Hex | Use |
| --- | --- | --- | --- |
| Highlight | Champagne leaf | `#F1E3B8` | Specular edges on gold, light glints |
| Light gold | Pale aurum | `#DDBF73` | Large gilded surfaces in light |
| Core gold | Burnished gold | `#C09A45` | Main gold, buttons, hairlines on dark |
| Deep gold | Antique bronze-gold | `#8F6B26` | Gold in shadow, hairlines on light |
| Shadow gold | Umber | `#4A3512` | Darkest gold, engraved recesses |
| Mix 1 | Oxblood | `#4B1A1E` | Roman imperial red, rich fabrics and plaster |
| Mix 2 | Basalt ink | `#14110F` | Near-black with warmth |
| Mix 3 | Aegean cobalt | `#0B3C8C` | Cool counterweight, sky and satin |
| Ground | Travertine ivory | `#F4EEDD` | Page and stone, never pure white |

Rule of use: gold is 5 to 15 percent of any frame. Oxblood or cobalt carries the mood. Ivory carries the legibility. Gold on ivory needs the deep tones (`#8F6B26` or darker) for text and hairlines; bright gold on ivory fails contrast [V, contrast computed 2026-12-19: `#C5A35A` on `#F7F3E8` is 2.16:1, `#806018` is 5.26:1].

Gold is the "premium" accent in all four concepts. Concept 1 uses it lightly on purpose (the calm, plain option). Concept 2 is gold-forward (the richest one). Concepts 3 and 4 sit between.

### 1.3 Type direction (for the in-image mockups and the later build) [I]

- Wordmark and small caps labels: **Roman inscription capitals** (Cinzel or Trajan style), generous letter spacing.
- Headline: a **high-contrast editorial serif** (Cormorant Garamond, Canela or similar), tight leading.
- Body and UI: a calm grotesque (Inter). Numbers and status: a monospace (IBM Plex Mono).
- Legibility of numbers and status outranks decoration (D-14).

### 1.4 Copy used inside the stills

All copy is short on purpose. The brand text "Oriel" is a placeholder until B-03 is decided.

| Item | Text |
| --- | --- |
| Navigation | Borrow, Earn, Proof, Docs |
| Nav button | Launch app |
| Chip | Testnet |
| Product card title | Your position |
| Card rows | Pledged 1,200,000 shares; Borrowed 1,000,000 USDC; Loan to value 83.5%; Status Active |
| Card note | Shares stay in your account |

These numbers match the live testnet demo receipts (`docs/prd.md` section 8, [V, 2026-12-19]); they are demo values, not a yield claim.

### 1.5 Guardrails for every prompt

- No real brand names, logos, trademarks or real people. Laptops and phones are unbranded.
- No invented yield or APY numbers, no regulator seals, no "insured" or "guaranteed" wording.
- Hands and faces must be anatomically correct. Every prompt says so.
- Style words are traits, not artist names.

## 2. Concept 1: Aqueduct (light, calm, private-bank)

**One line.** A monumental Roman aqueduct crosses a misty valley; a ribbon of liquid gold runs along its top while the stone below never moves.

**Why it fits Oriel.** Water, or gold, flows (liquidity). The arches are rooted in the earth (ownership). The headline says it without a sentence: the thing that flows is not the thing that stands.

**Mood and palette.** Pale morning sky, travertine, ivory, cobalt haze. Gold is a quiet accent: the ribbon, gilded ornament, one hairline. This is the "very plain" option and the safest one for institutions.

**Ornament.** Carved acanthus leaves on the Corinthian capital, a bronze lion-head spout, gilded egg-and-dart molding on the parapet. Decoration stays at the frame edge so the center stays legible.

**Headline in the still.** "Make your shares work, without ever leaving your wallet." (your option 1)

### 2.1 Prompt A: hero page still

```text
Generate an image of a premium website landing page design, shown as a flat desktop screenshot with no browser frame and no device frame, wide landscape 1536x1024.

PURPOSE: the hero screen of a Stellar finance protocol called Oriel that lets holders borrow dollars against tokenized fund shares that never leave their own account. It must feel institutional, serene and luxurious, like a Swiss private bank crossed with a neoclassical landscape painting.

BACKGROUND ART (full bleed behind the page): a monumental Roman aqueduct of honey-coloured travertine arches crossing a misty river valley, painted in the manner of an 18th century Italian view painting with a cinematic matte-painting finish. Pale morning sky in soft cobalt haze (#0B3C8C fading to #DCE6F2) with slow cumulus clouds. A thin ribbon of liquid satin gold (#C09A45 with champagne highlights #F1E3B8) runs along the channel on top of the aqueduct and spills toward the lower right. Warm sunlight from the upper left, long soft shadows, aerial haze between hills. The painting is calm and ordered, with the left 45 percent of the frame kept as quiet sky and haze for text.

FOREGROUND ORNAMENT (frame edge only): bottom left corner, a weathered marble parapet with a carved Corinthian capital, acanthus leaves, and gilded egg-and-dart molding catching the light. Realistic stone grain, tiny chips, a trace of moss. Keep it low and out of the text area.

PAGE LAYOUT, top to bottom:
1. Navbar across the top, ivory frosted glass (#F4EEDD at 80 percent), hairline bottom border in antique gold (#8F6B26). Left: a small mark made of 9 gold dots arranged in an arch, then the wordmark "ORIEL" in Roman inscription capitals with wide letter spacing. Center: links "Borrow", "Earn", "Proof", "Docs". Right: a small rounded chip "Testnet" and a dark button "Launch app" in basalt ink (#14110F) with a thin gold outline.
2. Left column, vertically centered: a small caps label "SELF-CUSTODY FINANCE" in gold, then the headline in a refined high-contrast editorial serif, three lines, ink colour #26251F, exact words: "Make your shares work, without ever leaving your wallet." Under it, two lines of Inter body text in #4B4A43, exact words: "Borrow dollars against tokenized fund shares in one signature. They stay in your own account." Then two buttons: a solid basalt "Launch app" and a ghost button "See the proof".
3. Right side, floating over the painting, one product card in frosted ivory glass with a gold hairline, rounded 14px, soft shadow. Title "Your position". Four rows with small caps labels on the left and IBM Plex Mono values on the right: "Pledged  1,200,000 shares", "Borrowed  1,000,000 USDC", "Loan to value  83.5%", "Status  Active" with a small green-teal dot. A closing line in small italic serif: "Shares stay in your account."

LIGHT AND COLOUR: warm light from upper left, cobalt haze, ivory and travertine surfaces, gold under 12 percent of the frame. High legibility: text has strong contrast against its background.

TEXT: render only the words quoted above, spelled exactly. No other text, no lorem ipsum, no fake logos, no watermarks.

CONSTRAINTS: no purple gradients, no glassmorphism blobs, no stock-photo people, no neon, no 3D coins, no cartoon style, no flat vector clip-art. Looks like a painted fine-art background with a real, expensive web design on top. Anatomically and architecturally correct arches with consistent perspective.
```

### 2.2 Prompt B: art plate (no text)

```text
Image 1 is the style and composition reference. Generate a new image, wide landscape 1536x1024, with no text, no UI, no logo and no watermark.

SCENE: a monumental Roman aqueduct of honey-coloured travertine arches crossing a misty river valley, painted like an 18th century Italian view painting with a cinematic matte-painting finish. A thin ribbon of liquid satin gold runs along the channel on top and spills over the right edge. Pale morning sky in cobalt haze (#0B3C8C to #DCE6F2), slow cumulus clouds, warm sunlight from the upper left, long soft shadows, aerial haze between distant hills.
FOREGROUND, bottom left: a weathered marble parapet with a carved Corinthian capital, acanthus leaf carving, gilded egg-and-dart molding, a bronze lion-head spout with a thread of gold water falling into a small gilded basin. Realistic stone grain and fine chips.
COMPOSITION: eye level slightly low, 35mm look, strong one-point perspective, the aqueduct runs diagonally from left to the right third. The left 45 percent of the frame is calm sky and haze for headline text. Keep the horizon around the golden-ratio line.
PALETTE: travertine #D9C9A3, ivory #F4EEDD, cobalt haze, gold #C09A45 with highlights #F1E3B8. Gold covers under 12 percent of the frame.
CONSTRAINTS: no people, no text, no purple gradients, no cartoon, no 3D coins, no modern objects. Keep the same colours, lighting and painting style as image 1.
```

## 3. Concept 2: The Threshold (dark, cinematic, gold-forward)

**One line.** A lone figure stands under the great arch of a Roman basilica at dusk, holding a tablet that glows with warm gold light.

**Why it fits Oriel.** The arch is the window of the name; the glow is the asset in the holder's own hand. Ceremony and trust, "this is yours". It is also the richest use of the Oriel Gilt palette: gold, oxblood and basalt.

**Mood and palette.** Basalt ink, oxblood plaster, burnished gold, a single raking light. A fine ring of gold dots hovers over the arch, a quiet echo of the mark.

**Headline in the still.** "Your assets stay home. They still go to work." (your option 2, tightened)

### 3.1 Prompt A: hero page still

```text
Generate an image of a premium dark website landing page design, shown as a flat desktop screenshot with no browser frame and no device frame, wide landscape 1536x1024.

PURPOSE: the hero screen of a Stellar finance protocol called Oriel. Holders keep tokenized fund shares in their own account, borrow dollars against them, and the shares keep earning. The feel is institutional, ceremonial and rich, like a heritage bank vault seen through a Renaissance painting.

BACKGROUND ART (full bleed): the interior of a colossal Roman basilica at dusk, a single great round arch framing the view, coffered barrel vault above, weathered oxblood plaster walls (#4B1A1E) with the faint ghost of an old fresco, travertine columns with worn Corinthian capitals, a polished basalt floor (#14110F) that reflects light. One robed figure in an ivory and ochre toga, seen from behind and small in the frame, stands centered under the arch holding a tablet that glows with warm gold light (#C09A45). A single low shaft of golden sunlight rakes in from the right, with floating dust motes. A marble statue stands in a niche on the left. Over the arch hovers a very fine thin circle of small gold dots with two faint crosshair lines, like an astronomical instrument. Painterly, cinematic, subtle film grain, slightly desaturated except for the gold glow.

PAGE LAYOUT, top to bottom:
1. Navbar across the top, translucent basalt glass (#14110F at 70 percent), hairline bottom border in burnished gold. Left: a mark of 9 gold dots arranged in an arch and the wordmark "ORIEL" in Roman inscription capitals, wide letter spacing, champagne colour (#F1E3B8). Center: links "Borrow", "Earn", "Proof", "Docs" in warm white. Right: a small chip "Testnet" and a gold button "Launch app" (#C09A45 fill, dark text).
2. Centered in the upper middle of the arch: a small caps label "SELF-CUSTODY FINANCE" in gold, then the headline in an elegant high-contrast editorial serif in warm white (#F5F0E3), two lines, exact words: "Your assets stay home. They still go to work." Under it one line of Inter body text in #D8D2C2: "Borrow against tokenized fund shares without moving them out of your account." Then two buttons: gold "Launch app" and a ghost button "See the proof".
3. Bottom right, floating over the floor: one product card in dark smoked glass with a thin gold hairline and rounded 14px corners. Title "Your position". Four rows with small caps labels left and IBM Plex Mono values right: "Pledged  1,200,000 shares", "Borrowed  1,000,000 USDC", "Loan to value  83.5%", "Status  Active" with a small teal dot. Closing line in small italic serif: "Shares stay in your account."

LIGHT AND COLOUR: dark with one warm source. Gold stays under 15 percent of the frame, oxblood and basalt carry the mood. Text sits on the darkest, calmest region of the painting with strong contrast.

TEXT: render only the words quoted above, spelled exactly. No other text, no lorem ipsum, no watermark.

CONSTRAINTS: no purple, no neon, no glitter, no lens flare overkill, no cartoon, no stock-photo faces, no 3D coins. The figure has correct human proportions. Architecture is geometrically consistent.
```

### 3.2 Prompt B: art plate (no text)

```text
Image 1 is the style and composition reference. Generate a new image, wide landscape 1536x1024, with no text, no UI, no logo and no watermark.

SCENE: the interior of a colossal Roman basilica at dusk framed by one great round arch, coffered barrel vault above, weathered oxblood plaster walls (#4B1A1E) with the ghost of an old fresco, travertine columns with worn Corinthian capitals, polished basalt floor (#14110F) reflecting the light. One robed figure in ivory and ochre, seen from behind and small, stands centered under the arch holding a tablet that glows with warm gold (#C09A45). A low raking shaft of golden light from the right with dust motes. A marble statue in a niche on the left. Over the arch, a very fine thin circle of small gold dots with two faint crosshair lines.
COMPOSITION: symmetrical one-point perspective, 24mm low angle, the figure at the golden-ratio point below center. The upper center of the arch is calm dark space for a headline. The bottom right is calm floor for a card.
FINISH: painterly cinematic realism, subtle film grain, soft vignette. Gold under 15 percent of the frame.
CONSTRAINTS: no text, no UI, no purple, no neon, no cartoon, no modern objects. Keep the same colours, light and style as image 1.
```

## 4. Concept 3: Woven Marble (tactile, surreal, the most original)

**One line.** A Roman arch, a column and a cloud sculpted entirely from woven satin, lit like a macro fashion photograph.

**Why it fits Oriel.** It is the "raw tactile material" from the founder brief: real fabric, real light, a diagonal twill weave you can almost feel. Nobody in finance looks like this. Stone has become fabric: soft, owned, yours.

**Mood and palette.** Aegean cobalt satin and pale gold satin, ivory page. Gold is the second colour, not the first. A clean, light layout lets the image carry the page.

**Headline in the still.** "Liquidity, without letting go." (short, so the image stays the hero)

### 4.1 Prompt A: hero page still

```text
Generate an image of a premium website landing page design, shown as a flat desktop screenshot with no browser frame and no device frame, wide landscape 1536x1024.

PURPOSE: the hero screen of a Stellar finance protocol called Oriel for borrowing dollars against tokenized fund shares that stay in the holder's own account. Calm, modern, tactile, unmistakably high-end.

PAGE BACKGROUND: warm ivory (#F4EEDD).

HERO IMAGE: a large rounded panel (radius 28px) filling the right 60 percent of the screen and bleeding to the top and bottom edges. It is a macro studio photograph of a miniature Roman triumphal arch, one Ionic column and a drifting cloud, all sculpted entirely from woven satin fabric. The weave is clearly visible: fine diagonal twill ribbing, individual threads catching light with sharp specular glints, soft pleats and folds with deep shadows in the creases. Colours: Aegean cobalt satin (#0B3C8C) for the arch and cloud, pale gold satin (#DDBF73 with champagne highlights #F1E3B8) for the column and the arch trim, a gentle cobalt-to-pale-blue gradient behind. A single large softbox raking light from the upper left. Shallow depth of field, very tactile, fashion-editorial quality, no plastic look.

PAGE LAYOUT:
1. Navbar across the top over ivory, no fill, hairline bottom border in antique gold (#8F6B26). Left: a mark of 9 dots arranged in an arch and the wordmark "ORIEL" in Roman inscription capitals with wide letter spacing, ink colour #26251F. Center: links "Borrow", "Earn", "Proof", "Docs". Right: a small chip "Testnet" and a dark pill button "Launch app" in basalt ink (#14110F).
2. Left column, vertically centered: small caps label "SELF-CUSTODY FINANCE" in antique gold, then the headline in a refined high-contrast editorial serif, two lines, exact words: "Liquidity, without letting go." Under it two lines of Inter body text in #4B4A43: "Borrow dollars against tokenized fund shares. They never leave your own account." Then two buttons: a solid basalt "Launch app" and a ghost button "See the proof".
3. Overlapping the lower left edge of the image panel, one small product card in white frosted glass with a gold hairline, rounded 14px, soft shadow. Title "Your position". Rows with small labels left and IBM Plex Mono values right: "Pledged  1,200,000 shares", "Borrowed  1,000,000 USDC", "Loan to value  83.5%", "Status  Active" with a teal dot.

TEXT: render only the words quoted above, spelled exactly. No other text, no watermark.

CONSTRAINTS: the satin must read as real woven fabric with visible thread texture, not as plastic, glass, chrome or a digital gradient. No purple, no neon, no cartoon, no 3D coins, no people. Gold under 15 percent of the frame.
```

### 4.2 Prompt B: art plate (no text)

```text
Image 1 is the style and composition reference. Generate a new image, wide landscape 1536x1024, with no text, no UI and no watermark.

SUBJECT: a macro studio photograph of a miniature Roman triumphal arch, one Ionic column and a drifting cloud, all sculpted entirely from woven satin. Visible diagonal twill ribbing, individual threads with sharp specular glints, soft pleats with deep shadows in the creases. Arch and cloud in Aegean cobalt satin (#0B3C8C), column and trim in pale gold satin (#DDBF73 with highlights #F1E3B8). Background a smooth cobalt to pale blue gradient.
COMPOSITION: arch left of center, column right of center, cloud above, large calm area at the left for text. 85mm macro look, shallow depth of field, softbox light from the upper left.
CONSTRAINTS: real fabric weave, not plastic, glass or chrome. No text, no people, no purple, no 3D coins. Keep the same colours, light and style as image 1.
```

### 4.3 Variation (richer): Oxblood and gold satin

After Prompt B, ask: "Same scene, same composition, but the arch and cloud in oxblood satin (#4B1A1E) with a dark basalt background (#14110F), and the column and trim in burnished gold satin (#C09A45). Keep the weave, light and camera." This gives a dark twin for the Proof page and dark mode.

## 5. Concept 4: Merchant and Ledger (painted people, warm, human)

**One line.** Three figures in Roman dress around a marble table study a tablet and a phone, while a small marble column stays safe under a glass bell jar.

**Why it fits Oriel.** The bell jar is the whole product: the asset is visible and protected, never taken. The figures are the humans who borrow against it. It is the warmest and most "story" concept, closest to the painted-people references.

**Mood and palette.** Terracotta and oxblood background with the ghost of old script, ivory marble, burnished gold in the ledger and the jar's base. Warm Baroque light.

**Headline in the still.** "The shares stay on the table. The dollars come to you."

### 5.1 Prompt A: hero page still

```text
Generate an image of a premium website landing page design, shown as a flat desktop screenshot with no browser frame and no device frame, wide landscape 1536x1024.

PURPOSE: the hero screen of a Stellar finance protocol called Oriel that lets holders borrow dollars against tokenized fund shares that never leave their own account. Warm, human, institutional.

PAGE BACKGROUND: warm cream (#F4EEDD) with a thin outer margin.

HERO PANEL: a large rounded panel (radius 24px) across the page under the navbar, filled with a Baroque chiaroscuro oil painting with fine craquelure. Terracotta plaster wall (#9C4A33 deepening to #4B1A1E at the edges) with the faint ghost of old handwritten script. Three figures in Roman dress gather around a marble table in warm candle-like light from the left: an older man with a grey beard in an oxblood toga, a woman in an ochre stola with a gold fibula brooch, and a young scribe in cream linen. They look down with focused, intelligent expressions at an unbranded tablet showing a small position card and an unbranded smartphone. On the table: a wax tablet ledger with a gilt edge, a brass astrolabe, and a small marble Ionic column displayed under a glass bell jar on a gold base. Correct anatomy, natural hands with five fingers each, believable faces, no uncanny skin.

PAGE LAYOUT:
1. Navbar above the panel on cream, hairline bottom border in antique gold (#8F6B26). Left: a mark of 9 dots in an arch and the wordmark "ORIEL" in Roman inscription capitals, ink #26251F. Center: links "Borrow", "Earn", "Proof", "Docs". Right: chip "Testnet" and a dark pill button "Launch app".
2. Over the upper left of the panel, on the calm terracotta wall: a small caps label "SELF-CUSTODY FINANCE" in champagne (#F1E3B8), then the headline in a refined editorial serif in warm white (#F5F0E3), two lines, exact words: "The shares stay on the table. The dollars come to you." Under it one line of Inter body text in #EADFCB: "Borrow against tokenized fund shares. They never leave your account." Then a gold button "Launch app" (#C09A45 fill, dark text).
3. Bottom right corner of the panel, over a calm part of the painting: one small card in dark smoked glass with a thin gold hairline, rounded 14px. Title "Your position". Rows in IBM Plex Mono: "Pledged  1,200,000 shares", "Borrowed  1,000,000 USDC", "Loan to value  83.5%", "Status  Active" with a teal dot.

TEXT: render only the words quoted above, spelled exactly. No other text, no watermark, no brand logo on any device.

CONSTRAINTS: this must read as a genuine oil painting, not a digital illustration or AI collage. No cartoon, no neon, no purple, no 3D coins, no stock-photo smiles. Consistent light from one source.
```

### 5.2 Prompt B: art plate (no text)

```text
Image 1 is the style and composition reference. Generate a new image, wide landscape 1536x1024, with no text, no UI and no watermark.

SCENE: a Baroque chiaroscuro oil painting with fine craquelure. Terracotta plaster wall (#9C4A33 to #4B1A1E at the edges) with the ghost of old handwritten script. Three figures in Roman dress around a marble table in warm side light from the left: an older bearded man in an oxblood toga, a woman in an ochre stola with a gold fibula, a young scribe in cream linen. They study an unbranded tablet and an unbranded smartphone. On the table: a gilt-edged wax tablet ledger, a brass astrolabe, and a small marble Ionic column under a glass bell jar on a gold base.
COMPOSITION: figures in the lower right two thirds, the upper left third is calm wall for a headline. 50mm look, slight low angle, the bell jar at a golden-ratio point.
CONSTRAINTS: correct hands and faces, true oil-paint texture, one light source. No text, no brand marks, no cartoon, no neon, no purple. Keep the same palette, light and painterly style as image 1.
```

## 6. The mark and the wordmark (all concepts)

Founder liked the ring of dots (reference #8). The Oriel idea is an **arch of dots**: nine dots on a round arch, the top dot slightly larger, like a window opening. Dot sizes vary so the shape reads as an arch, a window, and an orbit at once.

### 6.1 Prompt: mark exploration

```text
Generate an image: a 3 by 2 grid of six logo mark explorations for a finance protocol called Oriel, flat 2D vector style on a plain warm ivory background (#F4EEDD), each mark in solid basalt ink (#14110F), square cells with generous space, no text, no gradients, no shadows.

Common idea: nine to eleven round dots arranged along a round Roman arch, the dot at the top slightly larger, the dots gradually changing in size so the shape reads as an arch, a window and an orbit at once. Variations: (1) evenly spaced dots, a thin baseline under the arch; (2) dots of two sizes, alternating; (3) an arch of dots with one gold dot (#C09A45) at the top; (4) a doubled arch, inner and outer; (5) the arch dots and a small horizontal bar like a threshold; (6) the arch drawn with dots that fade from large at the top to small at the base. Crisp edges, perfectly round dots, balanced, works at 24px.
```

### 6.2 Prompt: wordmark and lockup

```text
Generate an image: the wordmark "ORIEL" in Roman inscription capitals in the style of Trajan, wide letter spacing, thin serifs, set next to the arch-of-dots mark from image 1, flat 2D vector style. Show three lockups on one sheet: horizontal on ivory (#F4EEDD) in basalt ink (#14110F), horizontal on basalt (#14110F) in champagne (#F1E3B8), and a stacked version with the mark above the word. Very clean, even optical spacing, no gradients, no shadows, no other text.
```

Note: gpt-image outputs raster. The lead will redraw the chosen mark as an SVG in code from the exact dot positions, so do not worry about vector output.

## 7. Iteration lines (one change at a time)

Use these after a result is close. Each ends with a keep clause.

- Too busy: "Remove the secondary details. Keep the composition, palette, lighting and text exactly."
- Gold too yellow: "Make the gold a deeper brushed satin gold with a warm reddish depth, less saturated. Keep everything else."
- Gold too much: "Reduce gold to about 8 percent of the frame, keep it only on hairlines and the button. Keep everything else."
- Text typos: "Fix only the text: headline must read exactly `...`. Change nothing else."
- Faces or hands wrong: "Fix the hands and faces to correct anatomy. Keep pose, clothing, light and composition."
- Too digital: "Add real paint texture and fine craquelure, soft film grain, a little edge softness. Keep composition and colours."
- Crop for mobile: "Re-compose the same scene in portrait 1024x1536, subject centered in the lower two thirds, calm space above for the headline. Keep palette and style."

## 8. Files to save

Candidates stay on your machine in a git-ignored scratch folder; the lead copies the chosen set into the app.

| File | Prompt | Notes |
| --- | --- | --- |
| `c1-aqueduct-a.png`, `c1-aqueduct-b.png` | 2.1, 2.2 | |
| `c2-threshold-a.png`, `c2-threshold-b.png` | 3.1, 3.2 | |
| `c3-woven-a.png`, `c3-woven-b.png`, `c3-woven-dark.png` | 4.1, 4.2, 4.3 | |
| `c4-merchant-a.png`, `c4-merchant-b.png` | 5.1, 5.2 | |
| `mark-explore.png`, `wordmark-lockup.png` | 6.1, 6.2 | |

After the pick, the chosen B plate becomes `apps/web/public/art/hero.jpg` (and a `hero-mobile.jpg` crop), plus an Open Graph card. The lead will request only the textures and empty-state plates the screens actually need.

## 9. Review checklist before sending a pick

- Does the headline read in under two seconds, with strong contrast?
- Do the numbers and the status in the card stay legible at small size?
- Is gold under about 15 percent of the frame, and is it satin, not yellow?
- Are hands, faces and arches correct?
- Does it look like it belongs to a bank you would trust, not a crypto landing page?
- Would it still look right with the text typos removed, because the real page is built in HTML?

## 10. Sources

- OpenAI image prompting guide, checked 2026-12-14 through `hub-assets` `prompt-craft.md`: labeled sections, quoted exact text, hex codes, named fonts, 1536x1024, "image 1" references for edits.
- Founder brief D-14 and `docs/OPEN-DECISIONS.md`; contrast numbers computed 2026-12-19 for the Travertine and Basalt palettes.
- Demo numbers: `docs/prd.md` section 8 and `deployments/testnet-demo-receipts.json` [V, 2026-12-19].
