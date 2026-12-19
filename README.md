# Cadence (SillyTavern-Cadence)

แกนกลางด้านภาษา จังหวะ และสถานะหน้าฉากสำหรับนิยายและโรลเพลย์ภาษาไทยบน **SillyTavern** และ **TauriTavern** (ออกแบบเพื่อใช้งานบนมือถือ iPhone/iPad เป็นหลัก)

ทำงานแบบ **Type A (`Cadence v0.2.json` Universal Preset + Extension Composer)** เพื่อให้ Prompt Cache ติดเต็มทุกเทิร์น สลับทั้ง Adapter และค่า Sampling ตามค่ายโมเดลให้อัตโนมัติโดยไม่ต้องเปลี่ยนพรีเซตเอง หลบทางอัตโนมัติเมื่อสลับไปใช้พรีเซตอื่น และแบ่งเขตการทำงานกับ **Memory Hub**, **Ouroboros**, **Slop Guard**, **As you command** และ **Preset Formatting** โดยไม่ตีกัน

---

## ความสามารถปัจจุบัน (v0.4.3 — Depth & Length Calibration, Craft Upgrade & TauriTavern Stability)

### ใหม่ใน v0.4.1–0.4.3
- **อัปเกรดไฟล์พรีเซตเป็น `Cadence v0.2.json`:** เพิ่ม `"verbosity": "high"` และตั้งค่า `openai_max_tokens: 8192` ให้ตรงกับตัวส่งออก (ทุกครั้งที่ไฟล์พรีเซตมีการเปลี่ยนแปลงจะขยับเลขเวอร์ชันพรีเซตขึ้นเสมอเพื่อให้แยกไฟล์ใหม่ได้ชัดเจนเวลาเข้า ST/TT)
- **เลขเวอร์ชันบนหัวหน้า Extensions + ตัวช่วยเช็ก/โหลดเวอร์ชันใหม่บน VPS:** แสดงเลขเวอร์ชันต่อท้ายชื่อบนหัว drawer พร้อมปุ่ม `เช็คเวอร์ชัน` และ `โหลดเวอร์ชันล่าสุด` + toast แตะโหลดใหม่เมื่อติดแคชเดิมบน VPS
- **ปรับจูนความยาวแบบย่อหน้าบรรยายจริง (Substantive Narrative Paragraphs) + Micro-Beat Unfolding + `verbosity: "high"`:** เปลี่ยนจากการกะตัวอักษรไทยมาเป็นเกณฑ์ย่อหน้าบรรยายจริง (`compact` 3–4 · `flow` 5–7 · `novel` 6–8 · `full` 9–12 ย่อหน้า ไม่นับบทพูดเดี่ยวและแท็ก `<hud>`) พร้อมคำสั่งต้านการหดความยาวใน Zone C และเปิด `verbosity: "high"` แบบ Provider-Safe (ไม่เติมคีย์ใส่ค่ายที่ไม่รองรับ)
- **ยกระดับงานเขียนไทย & การรับมุก (Zero `<planning>` · Cache-Safe):** เพิ่ม Trope Radar (`CRAFT / EARN / SUBVERT` โดย `CRAFT` ชนะ `SUBVERT` เสมอ), Subtext 3 ชั้น (`SAID / MEANT / HIDDEN`), Card Truth, Tone Lock, เกราะภาษาไทย (Pro-drop, Vocative Guard, Cultural Gate), บรรทัด `SOUND` ในสไตล์การเขียน, และ Lexical Rotation ในฉากผู้ใหญ่
- **โหมดพิมพ์จุดเดียวต่อเนื่อง (`DOT-CONTINUE`) & Fresh Swipe `[Variance]`:** พิมพ์ `.` เดี่ยวเพื่อเดินฉากเดิมต่อทันที (ไม่จับ `...`/`…`) พร้อมรหัสสุ่ม `[Variance: xxxxxxxx]` ใน Zone C เฉพาะตอนปัด Swipe โดยไม่กระทบ Prompt Cache ของ Zone A/B
- **กวาด `—` (Em-Dash) ออกจากพรอมต์ทั้งหมด:** ปลอดตัวอักษร `—` (U+2014) ใน Zone A และ Zone C เพื่อไม่ให้โมเดลเผลอเลียนแบบลงบทบรรยายไทย
- **เสถียรภาพบน TauriTavern & การซ่อน `<hud>`:** ซิงก์สถานะพรีเซตเมื่อสลับ Connection Profile (`CONNECTION_PROFILE_LOADED`) และหลาย `prompt_order`, กัน `dryRun`/`yielded` ทับสถานะ, ซ่อนการ์ด Anti-Rut ตอนหลบทาง, และคงตัวเฝ้าซ่อน `<hud>` แบบเบาต่อเนื่องหลังจบเทิร์น

### ใหม่ใน v0.4.0
- **ขยายเพดานความยาวนิยายไทย & `max_tokens` + Earned Callbacks:** `compact` (`6144`), `flow`/`novel` (`8192`), `full` (`12288`) พร้อมสิทธิ์หยิบปมเก่า/คำสัญญา/บาดแผลเดิมมาขยี้ต่อในฉาก
- **Multi-Model Adaptive Reasoning + ปุ่ม `คิดลึก` + Strategic Intimacy:** ปรับระดับ Reasoning 3 ชั้นตามค่ายโมเดล แท็กการ์ด (`Mystery`/`Mindgames`/`Politics`) ความซับซ้อนรายเทิร์น และปุ่ม One-Shot **คิดลึก** บนแถบ Beat Bar พร้อมแยก `Drive` และ `Lust` (หวานล้วน vs คลื่นใต้น้ำ)
- **เกราะฉากผู้ใหญ่ (Adult Fiction Frame) & CoT Literary Craft Steering:** Toggle ที่ 9 (`อัตโนมัติ` / `เปิดตลอด` / `ปิด`) ส่ง Cooperative Handshake ต่อท้าย Zone C แบบไม่ทำลาย Prompt Cache และบังคับ CoT ให้ทุ่มเทกับซับเท็กซ์และวรรณศิลป์ไทย
- **OOC Refusal Guard:** ตรวจจับข้อความปฏิเสธแบบ AI โดยไม่จับผิดบทสนทนาตัวละคร พร้อมปุ่ม 1 แตะลบแล้วเจนใหม่ และดักลบซาก OOC อัตโนมัติตอนกด Regenerate/Swipe
- **Clean Swipe Timeline + Fresh Swipe Divergence:** แก้บั๊คสถานะ `<hud>` รั่วจาก Swipe เก่า พร้อมหมุนเลนส์แตกทางเลือกใหม่ 3 แบบ + Opening-Phrase Anti-Clone + Temperature Micro-Boost (ยกเว้น Claude ตอนเปิด Thinking)
- **Standalone Auto-Pacer & โหมดปิดตาสุ่มปม (0 API Call):** นาฬิกาปล่อยปมลับ 3 ขั้น (`foreshadow` → `pressure` → `reveal`) + ปลุกฉากนิ่งอัตโนมัติ + ย้อนไทม์ไลน์ตรงเป๊ะเมื่อลบ/Swipe + โหมดปิดตาซ่อนสปอยล์ และหลบทางให้ Ouroboros อัตโนมัติ

### เฟส 1 — Core Engine, Universal Auto-Sampling & Beat Mode
- **Universal Preset (`Cadence v0.2.json`):** ใช้ไฟล์พรีเซตเดียวกับทุกค่ายโมเดล — ใช้หมุดข้อความล้วน `[[CADENCE:ZONE_A]]` / `[[CADENCE:ZONE_C]]` (ไม่โดน comment stripper กวาดทิ้ง และยังรองรับหมุดเก่าพร้อม Preset Fallback อัตโนมัติ) พร้อม Auto-Sampling 5 ค่าย + ค่าจูนเฉพาะ **Gemini 4 Helium** (`T=1.0`, `P=0.95`, `Effort=low`) ที่สลับให้อัตโนมัติตอนยิง API (`CHAT_COMPLETION_SETTINGS_READY`) ปิด `top_p`/Penalties ให้ Claude อัตโนมัติ และปรับแต่งรายค่ายได้ในหน้าตั้งค่า
- **Cache-First 3 Zones:** วางส่วนคงที่ไว้โซน A บนสุดก่อน World Info และส่งเฉพาะส่วนที่เปลี่ยนรายเทิร์นลงโซน C หลังประวัติแชท
- **Safe Auto-Yield + Live Preset Check:** ตรวจพรีเซตปัจจุบันแบบเรียลไทม์ หากสลับไปใช้พรีเซตอื่นที่ไม่มีหมุดของ Cadence ระบบจะหลบทางอัตโนมัติโดยไม่แตะทั้งพรอมต์และค่า Sampling
- **Core Prompt 80% + Thai-Native Craft:** เน้นอิสระโครงสร้างย่อหน้า ไม่ยึดสูตรตายตัว ขยายฉากแนวตั้งโดยไม่โรลแทน `{{user}}`
- **Model Adapter 20% + Helium Variant Swap + Flash-Tier Sub-Patch + Zone C Gate:** ตรวจจับชื่อโมเดลอัตโนมัติ 5 ค่าย (**Gemini 3.6–4.x** พร้อมสลับก้อนจูนเฉพาะ **Gemini 4 Helium**, **Claude Opus 5.5**, **GPT 5.5**, **DeepSeek 4.1 Flash**, **GLM 5.2**) พร้อมเสริมวินัยสำหรับรุ่น `flash / mini / lite` และบรรทัดเตือนความจำในโซน C
- **Thinking Language & Hygiene:** บังคับให้ Native Reasoning คิดเป็นอังกฤษย่อแบบกระชับแล้วเขียนคำตอบเป็นภาษาไทยธรรมชาติ
- **เกราะภาษาไทย (`เบา` / `เต็ม` / `ปิด`):** จับคู่อัตโนมัติตามค่ายโมเดล (`Gemini/Claude → เบา`, `GPT/DeepSeek/GLM → เต็ม`)
- **ระบบ Toggle 3 ชั้น (`ค่าฐาน → บอทนี้ → แชทนี้`):** ปรับสไตล์การเขียน แรงต้านตัวละคร ความยาวต่อเทิร์นแบบไทย มุมมอง (POV) และโมดูลย่อยแยกรายบอทและรายแชทได้
- **Beat Mode 5 สถานะบนปุ่มลอย:** `Auto` · `Hold Beat` · `Ready` *(One-shot ดีดกลับ Auto หลังจบ 1 เทิร์น)* · `Drive` · `Lust` — เปลี่ยนได้ใน 2 แตะ พร้อมส่งสัญญาณเชื่อม Ouroboros

### เฟส 2 — Composable `<hud>` & Zero-Flash Streaming
- **4 โมดูลถอดประกอบ:** `A. Scene` (`loc`, `time`, `cast` แยก Active/Ambient, `pos`), `B. Vibe` (`outfit`, `mood`, `dist`, `note`), `C. RPG` (`hp`, `mp`, `st`, `hand`, `inv` Delta `+`/`-`, `gold`), `D. Custom` (เพิ่มช่องเองได้ 1–3 ช่อง)
- **Extension-Folded State:** พับค่าสะสมจากข้อความที่ 1 ถึงปัจจุบันตรงตามไทม์ไลน์จริง 100% — กด Swipe, Edit, ลบ หรือย้อนแชท ค่าสถานะไม่เพี้ยน
- **3-Layer Zero-Flash Mask:** ซ่อนแท็ก `<hud>` และแท็กค้างท้ายสตรีม (`<h`, `<hu`, `<hud`) บนหน้าจอทันทีโดยไม่แตะข้อความต้นฉบับ และกวาด `<hud>` ออกจากประวัติแชททุกข้อความก่อนส่ง API เพื่อรักษา Prompt Cache
- **Auto-Yield สำหรับบอทที่มีเอนจินในตัว:** หลบทางอัตโนมัติเมื่อตรวจเจอบอทอย่าง *Nine Bells*, *Twin Rosary* หรือ *TavernHelper / MVU*
- **หน้าต่าง Bottom Sheet `#cad_hud`:** แตะปุ่มลอยเพื่อเปิดดูสถานะหน้าฉาก + แถบเปลี่ยน Beat Mode ทันที (กดค้างปุ่มลอยเพื่อข้ามไปแผงหลัก)

### เฟส 3 — Pre-Flight Profiler, Opposition Generator & Anti-Rut
- **Anti-Rut Detector 6 กฎเกณฑ์ไทย (0 โทเค็น):** สแกน 2–3 เทิร์นล่าสุดฝั่ง JS จับอาการซ้ำซาก (*ชะงักก่อนพูด*, *จบด้วยคำถาม*, *ท่าจบยืนรอผู้ใช้*, *ย่อหน้าปิดขยี้อารมณ์*, *นิ่งคิดเยอะจนฉากแช่แข็ง*, *ทรงย่อหน้าเท่ากันเป๊ะ*) ฉีด Nudge สูงสุด 1 บรรทัด/เทิร์น พร้อมคูลดาวน์รายกฎ, **Nudge Budget** หลบให้ Slop Guard 1 เทิร์น, และพักอัตโนมัติเมื่อสั่งผ่าน *As you command* หรืออยู่ในโหมด `Lust`
- **Local Pre-Scan & Coverage Meter (0 โทเค็น):** วัดขนาดการ์ด + Constant Lore + Keyword Lore พร้อมตัดโค้ด HTML/CSS/Script อัตโนมัติ แสดง `% ความครอบคลุม` และรายชื่อเอนทรีที่ถูกข้ามทั้งหมด (ไม่ตัดเงียบ) เลือกได้ 3 ขอบเขต (`แกนหลัก` / `อ่านครบทั้งหมด` / `กำหนดเอง`)
- **Pre-Flight Profiler (API รอบที่ 1):** เลือก Connection Profile แยกได้ คืนพรีวิวให้ติ๊กก่อนบันทึก ทั้งชุด Toggle + เหตุผลไทย, World Grounding 4 ช่องแบบปลอดสปอยล์, แท็กการ์ดมาตรฐานเชื่อม **Memory Hub ครบทั้ง 12 โมดูล** (รวม `Story`, `Time`, `Status`, `Mindgames`, `Cultivation` + `Slow-Burn`, แนะนำ `Status` คู่กับ HUD โหมด `romance`/`rpg` อัตโนมัติ) และผลตรวจฝ่ายตรงข้าม
- **Opposition Generator 3×3 (API รอบที่ 2):** เลือก Connection Profile แยก + เลือกลักษณะ (`บุคคล` · `กลุ่มอำนาจ` · `สถานการณ์`) × ความลึก (`ตื้น` · `กลาง` · `ลึก`) พร้อมแจ้งเตือนจังหวะของ Ouroboros และผนึก Seed ส่งให้ผ่าน `globalThis.Cadence.getOppositionSeed()`

---

## การติดตั้งและเริ่มใช้งาน

1. เปิด SillyTavern → **Extensions** → **Install extension** แล้ววาง URL ของรีโปนี้:
   ```text
   https://github.com/inathael-58/SillyTavern-Cadence
   ```
2. เปิด **Extensions → Cadence → พรีเซต Universal (Cadence v0.2)** แล้วกด **ส่งออก** เพื่อรับไฟล์ `Cadence v0.2.json` (หรือใช้ไฟล์ `presets/Cadence v0.2.json` จากรีโปนี้โดยตรง)
3. นำเข้า `Cadence v0.2.json` ในหน้า **Chat Completion Presets** ของ SillyTavern ครั้งเดียวจบ — เวลาสลับโมเดลระหว่าง Gemini / Claude / GPT / DeepSeek / GLM ตัว Extension จะปรับทั้ง Adapter และค่า Sampling ให้อัตโนมัติ

---

## คำสั่ง Slash Commands

- `/cad` — เปิดแผงควบคุมหลัก Cadence
- `/cad-hud` — เปิดหน้าต่าง Bottom Sheet HUD หน้าฉาก
- `/cad-debug` — รันรายงานตรวจปัญหาบนจอ (หรือกดปุ่ม **ตรวจปัญหา** ใน Extensions → Cadence)
