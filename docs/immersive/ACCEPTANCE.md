# วิธีตรวจรับฉากโต้ตอบ

[แผนงาน](ROADMAP.md) · [สเปก](SPEC.md) · [ข้อมูลทดสอบ](cases.json)

เอกสารและข้อมูลตัวอย่างกำหนดผลที่ต้องการ การผ่านชุดทดสอบเดิมของรีโปเพียงอย่างเดียวยังไม่ยืนยันว่าฟีเจอร์ใหม่นี้ทำงาน อ้างรหัสด้านล่างใน PR เพื่อให้ตรวจซ้ำได้

## วิธีใช้ fixture

`cases.json` มี 2 ชุด ชุดละ 24 เคส `auto` สำหรับ A และ `fx1` สำหรับ B เป็น raw assistant message ที่ผ่านการคัดกรองประเภทข้อความมาแล้ว ค่า context รายเคสทับ `defaults` เฉพาะ key ที่ให้มา `line` เริ่มจาก 1 บนข้อความดิบ รวมบรรทัดว่าง นับ CRLF ครั้งเดียว `stripped` คือผลเฉพาะ `stripFxLines` ก่อนตัวกรอง HUD/Cue ส่วน `items` ระบุเรียงตามตำแหน่งที่ต้องแสดง ถ้าไม่มีรายการคือคงร้อยแก้วเดิมและซ่อนเฉพาะ metadata ที่สงวน

นำโค้ดนี้ไปใช้ใน `tests/immersive-parser.test.mjs` หลังเพิ่มโมดูลตาม IS-01 สำหรับ A ให้คงเฉพาะชุด `auto` และ import ตัว parser หลัง IS-05 ใช้ทั้งคู่

```js
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseImmersive, stripFxLines } from '../immersive.js'

const source = new URL('../docs/immersive/cases.json', import.meta.url)
const cases = JSON.parse(readFileSync(source, 'utf8'))
for (const tc of [...cases.auto, ...cases.fx1]) {
  test(tc.id, () => {
    const context = { ...cases.defaults, ...tc.context }
    const { items } = parseImmersive(tc.raw, context)
    const observed = items.map(({ start, end, ...obj }) => {
      assert.ok(start >= 0 && start < end && end <= tc.raw.length)
      const line = tc.raw.slice(0, start).split(/\r?\n/).length
      const originalLine = tc.raw.split(/\r?\n/)[line - 1]
      assert.equal(tc.raw.slice(start, end), originalLine.trim())
      return { ...obj, line }
    })
    assert.deepEqual(observed, tc.items)
    if (tc.stripped !== undefined) {
      assert.equal(stripFxLines(tc.raw), tc.stripped)
      assert.equal(stripFxLines(tc.stripped), tc.stripped)
    }
  })
}
```

## A • เกณฑ์ที่ต้องผ่านก่อนเปิด Auto

| รหัส | วิธีทดสอบ | ผลที่ต้องได้ |
|---|---|---|
| P01 | A01–A03 เทียบตำแหน่ง slice กับต้นฉบับไทย อีโมจิและ CRLF | สองชิ้นแยกกันในฉากรถไฟและเรียงถูกทั้ง 2 ลำดับ |
| P02 | A04–A09, A20–A21 เพิ่มชื่อที่มีวงเล็บ จุด และเครื่องหมาย regex | ไม่พับคำพูดทั่วไป ไม่สวมความคิดให้ผู้เล่น คนอื่น หรือคนไม่รู้ชื่อ สไตล์ camera ยังพับจดหมายได้ |
| P03 | A10–A13, A19, A22–A24 เพิ่ม escaped cue, code fence เปิดค้าง และ reasoning ซ้อน | ไม่ใช้ข้อมูลจากโซนต้องห้าม ไม่เปลี่ยนผล fold HUD หรือ Cue |
| P04 | A14–A18 เพิ่มข้อความตรงกันซ้ำทั้งย่อหน้า เนื้อความยาวเท่าเพดานและเกินหนึ่งตัว | สูงสุดหนึ่งชิ้นต่อช่อง ไม่เดาตำแหน่ง ไม่แทรก markup หรือหั่นสระ |
| P05 | ข้อความขนาด 65,536 และ 65,537 units รวมคำเปิดจำนวนมากแต่ไม่มีคำปิด | ข้ามเมื่อเกินเพดาน ไม่มี exception หรือการทำงานเพิ่มแบบทวีคูณ |
| D01 | ใส่ A01 ใน `.mes_text` แยก `p` กดตั๋วก่อนและกดความคิดก่อน ทดสอบพับกลับทีละชิ้น | เลข 17B และเสียงในใจไม่ปรากฏในอีกชิ้น พับแยกกันได้ ไม่ขยับสถานะของเรื่อง |
| D02 | ทดลอง `p` ตรงข้อความ, `q`, ข้อความวางติด `br`, ลิงก์ในย่อหน้า, widget และย่อหน้าซ้ำ | แทนเฉพาะที่จับคู่แบบหนึ่งต่อหนึ่งได้ ที่เหลืออ่านตามเดิม ไม่มีของซ้ำ |
| D03 | กดต้นฉบับ → โต้ตอบ → ปิดโหมด แล้วเข้า Edit เทียบ reference โหนด ลิงก์และ raw ก่อน/หลัง | ข้อความเดิมและ listener อยู่ครบ ต้นฉบับไม่แสดง metadata ต่างจาก Edit |
| D04 | เรียก reconcile 20 ครั้งด้วย snapshot เดิม ทดสอบ renderer throw และลบ root ของการ์ดออกขณะต้นฉบับพับ | ครั้งปกติมีปุ่มชุดเดียว เปิดค้างได้ ไม่มี mutation ต่อเนื่อง เมื่อเสียหายเห็นต้นฉบับ |
| D05 | เปิดความคิด Swipe 0 → 1 → 0 แล้ว regenerate ด้วยข้อความเหมือนเดิม เปลี่ยน `swipe_id` | เริ่มพับใหม่ ชื่อและข้อความตรง Swipe ปัจจุบันเสมอ |
| D06 | เปิดการ์ด → Edit เปลี่ยนประโยค → ลบข้อความก่อนหน้า → เปลี่ยน branch และแชทระหว่างรอ frame | ยกเลิก callback เก่า มีเพียงข้อมูลของแถวใหม่แม้ `mesid` ตรงกัน |
| D07 | stream ทีละครึ่งคำ ต่อท้าย continue หยุดกลางอัญประกาศ ส่ง event จบซ้ำ | Auto รอจบ ไม่พับข้อมูลขาด ไม่เจนซ้ำ ไม่ลง listener ซ้อน |
| D08 | โหลดประวัติ 3 รอบ รีไซเคิล node เปลี่ยน `#chat` เรียก Tauri prepare/commit และจำลองลงทะเบียนล้มเหลว | แถวที่ remount กลับมาพับ ไม่มีข้อมูลเก่าค้าง ลงทะเบียนครั้งเดียวตามสัญญาเดิม |
| D09 | กดสลับ HUD/Cue, HUD Auto-Yield, Expand, Quick Dock, เปลี่ยนพรีเซตและปิด Cadence | ไม่เปลี่ยนปุ่มลอยหรือเครื่องมือข้อความ HUD/Cue ไม่หาย ปิด/Standby คืนร้อยแก้ว |
| D10 | ทดลอง role user/system, greeting แปลแล้ว, ไม่มี chat ID, แชทกลุ่ม, OOC และ impersonate | ไม่มีการ์ด ไม่อ่านตัวตนหรือข้อมูลสำรองจากข้อความอื่น |
| S01 | เริ่มด้วย settings เก่า ผสม global=auto, bot=off, chat=inherit แล้วตั้ง chat=auto | เริ่มปิด ลำดับมีผลเป็น off แล้ว auto แสดงแหล่งค่าถูกระดับ ไม่ถูกเปลี่ยนจาก Pre-Flight |
| S02 | ใช้ชื่อและข้อมูลที่มีแท็ก script, event attribute, entity, macro, URL, slash command, ปุ่มปลอม | ไม่ execute ไม่ fetch ไม่ navigate ไม่เรียก action ของแชท ไม่ log ข้อความส่วนตัว |
| S03 | ใช้ Tab, Enter, Space, Escape, screen reader และลดการเคลื่อนไหว | ลำดับ focus ถูก ปุ่มมีชื่อและสถานะ ไม่มีเฉลยใน accessibility tree ขณะพับ เอฟเฟกต์หยุดได้ |
| S04 | สลับ clean, fantasy, oriental, romcom, gothic ทั้งกลางวันและกลางคืน ทดลองฟอนต์ไทยยาวและธีม CSS ทับ | ทุกชิ้นอ่านได้ ไม่มีตัวอักษรชน metadata ไม่มี scroll แนวนอนเพิ่ม |

## B • เกณฑ์เพิ่มเติมก่อนอนุญาตให้โมเดลเสนอข้อมูล

| รหัส | วิธีทดสอบ | ผลที่ต้องได้ |
|---|---|---|
| F01 | B01–B03 เทียบ T/L/K, CRLF, HUD + Cue และ bare HUD | เนื้อเรื่องอยู่ครบ เปิดการ์ดถูกชนิด ลำดับก่อน HUD และ Cue |
| F02 | B04–B10 รวมข้อมูลซ้ำ ผิดตำแหน่ง คนผิด ตัวคั่นเกินและข้อมูลขาด | ไม่สร้างการ์ด B ลบเฉพาะบรรทัดสงวน ไม่กลืนร้อยแก้วข้างเคียง |
| F03 | B11–B18, B22–B24 และขนาด 160/161 ตัว | ปฏิเสธข้อมูลเสี่ยง เกินขนาด ผิดรูปแบบ ไม่แตะข้อความ inline หรือ protocol คนละรุ่น |
| F04 | B19–B21 ทดสอบเนื้อความซ้ำและชนิดแย่งช่องกัน | ถ้าซ้ำให้ Auto มาก่อน มิฉะนั้น B ได้ช่องที่ตรงกัน คงร้อยแก้วส่วนที่ไม่ได้พับ |
| F05 | เทียบ JS กับ regex ที่ deserialize จาก preset จริงทั้ง display และ prompt ทีละเคส รวม tabs 0–4 ตัว | เท่ากับ `stripped` ทุกเคส ตัดซ้ำไม่เปลี่ยนผล ไม่แตะข้อมูล user, system, tool หรือ array |
| F06 | สร้าง stream จากทุก prefix ของ B01–B03, B05–B06, บรรทัด `::cadence` และข้อมูลที่แยก text nodes | หลังแต่ละอัปเดตตรวจก่อน paint และหลัง commit ไม่เห็นข้อมูลเสริม ไม่ทิ้งข้อความปกติเมื่อ prefix ไม่ตรง |
| F07 | ทดลอง preset เก่า ใหม่ เปลี่ยนชื่อ ไม่มี ID, ID ซ้ำ, disabled, ผิด placement, regex ถูกแก้ และ Zone C ปิด | ขอข้อมูลเฉพาะเมื่อผ่านทั้งหมด มีทางส่งออกพรีเซตใหม่ ไม่มีการบังคับเขียนทับ |
| F08 | ใส่คำเฉพาะ `CANARY_FX_731` ใน B เท่านั้น ทดสอบ sentinel, fallback, dryRun, swipe, legacy preset และไม่ apply | ไม่มี canary ใน request ที่ Cadence ประกอบ ไม่มีการเปลี่ยน request ที่ yielded และข้อความดิบยังอยู่ |
| F09 | วางคำกระตุ้นเฉพาะใน payload แล้วเทียบกับเรื่องเดียวกันที่ลบ payload | Fresh Swipe, Pacer, Anti-Rut, OOC, intimacy, HUD และ Cue ให้ผลเท่ากัน ไม่มี payload ใน trace |
| F10 | เปลี่ยน Immersive → Auto → Off → Standby กับข้อความมี B แล้ว Edit | Auto ยังเปิดชิ้นเดิมได้ Off ไม่แสดงปุ่มหรือบรรทัดสงวนเมื่อ reader ทำงาน Edit แสดง raw ชัดเจน |
| F11 | ทดสอบ Tauri participant สำเร็จและล้มเหลว รวม remount ระหว่าง stream กับ ST ที่ใช้ observer | เส้นทางไม่ผ่านความสามารถให้หยุดขอข้อมูล ไม่มีข้อความข้าม Swipe ไม่เพิ่ม participant |

## การวัดคำขอและต้นทุน

ใช้ fixture ที่แต่งขึ้นและ stub โฮสต์ใน CI ให้ค่าผู้เล่น พรีเซต การตั้งค่า model และเวลาเหมือนกัน ล็อก entropy ของ Fresh Swipe หรืองดใช้ในคู่ที่วัด เปรียบเทียบ snapshot หลังทั้ง prompt-ready และ settings-ready แยก request ของ extension อื่นออก ห้ามบันทึกเนื้อหาแชทจริงลงหลักฐาน

| รหัส | ตัวทดลอง | เกณฑ์ผ่าน |
|---|---|---|
| C01 | ส่ง fixture เดียวกันด้วย Off และ Auto ใน build เดียวกัน ทุก family ที่รองรับ ทั้งเปิดและปิด HUD/Cue | `JSON.stringify` ของ messages และ sampling เท่ากันทุก byte ไม่มีคำสั่งแฝง Zone A/C |
| C02 | spy ที่ `sendRequest`, `generateRaw`, fetch, send, save และ event ของแชท เปิดหรือปิด 100 ครั้งหลัง render ในทุกโหมด | จำนวนเรียกเพิ่มจากการอ่านเป็น 0 ทั้งหมด ประวัติและช่องพิมพ์เท่าเดิม |
| C03 | Immersive เต็ม และ L/K เท่านั้น เทียบ Zone A/B/C กับ Auto | A และประวัติที่ล้างแล้วเท่าเดิม C เพิ่มไม่เกิน 360 code points รวมตัวคั่นและเกิดครั้งเดียว HUD reminder อยู่ท้ายเหมือนเดิม |
| C04 | ก่อนหน้าเป็น B → ส่งปกติ → Swipe → แก้/ลบ B → เจนใหม่ | พักคำสั่งตาม timeline จริง ไม่อาศัยจำนวนครั้งที่คลิก ย้อนสถานะได้ |
| C05 | quiet, AYC, OOC retry, impersonate, continue, Scene Break, dryRun และไม่รู้พรีเซต | ไม่มีคำสั่งในเทิร์นที่ห้าม dryRun เทิร์นปกติคิดขนาดถูกแต่ไม่แก้ state หรือ anchor |
| C06 | นำคำตอบจำลองอย่างน้อย 20 ตัวอย่างสลับมี/ไม่มี B และข้อมูลเสียมาหาค่าใช้จ่าย | รายงานแยกจำนวนเทิร์นที่อนุญาต จำนวนที่ผลิตได้ อัตราผิดรูป ขนาดคำสั่ง จำนวนอักขระที่ผลิตจริง และจำนวนคำขอเพิ่ม |

ก่อนขยายรูปแบบ Auto ให้ใช้ฉากที่แต่งเพิ่มต่างจาก fixture อย่างน้อย 30 ย่อหน้า ครึ่งหนึ่งเป็นตัวอย่างที่ควรพับและอีกครึ่งเป็นตัวอย่างกำกวม ระบุคำตอบที่ถูกต้องก่อนรัน รายงานจำนวนที่พับถูก พับผิด และพลาด แยกตามชนิด การพับผิดคนหรือซ่อนเนื้อเรื่องที่ไม่เข้าเงื่อนไขแม้เพียงกรณีเดียวบล็อกการขยายรูปแบบ

เมื่อมี tokenizer ตรงรุ่น ให้คำนวณ **ส่วนต่าง input** จากจำนวนโทเค็นของ request ทั้งก้อนในคู่เทียบ ไม่บวกทีละ fragment เพราะขอบเขตการตัดคำเปลี่ยนได้ วัด **ส่วนของ output** โดยเทียบคำตอบที่มีบรรทัดเสริมกับคำตอบเดียวกันเมื่อตัดบรรทัดนั้นออก รวมกรณีผิดรูปด้วย ระบุชื่อรุ่นและเครื่องมือ ถ้าไม่มี tokenizer ให้ระบุ “ยังไม่มีข้อมูลโทเค็นของรุ่นนี้” และแสดงตัวเลขอักษรแยก ห้ามใช้ตัวเลขจำลองเป็นราคาเรียกเก็บจริง

## การตรวจ release บนโฮสต์

- **R01** ทดสอบบน SillyTavern และ TauriTavern ระบุ build, browser/WebView, พรีเซตและธีมที่ใช้ รัน 320, 375, 390, 430 และ 768 CSS px ตรวจ iPhone/WebKit จริงอย่างน้อยหนึ่งเครื่องก่อนอ้างว่ารองรับ iOS ตรวจทั้งตัวอักษร 100% และ 200% ตัววัด `scrollWidth <= clientWidth + 1` ที่กล่องการ์ดและขนาดปุ่มอย่างน้อย 44 × 44 px
- **R02** สร้างประวัติจำลอง 1,000 ข้อความ mount 30 แถว วัดเทียบ Off และ Auto ที่เครื่องเดียวกัน ทำ warm-up 5 รอบ วัด 50 รอบ บันทึก median และ p95 ของ parse + reconcile เป้าหมาย p95 ไม่เกิน 8 ms ต่อแถวขนาด 4 KiB และไม่มีงานเฉพาะฟีเจอร์ยาวเกิน 50 ms นับจำนวน parser calls ต่อ event ห้ามสแกนประวัติ 1,000 ข้อความใหม่เมื่อเปิดการ์ด
- **R03** วนเปลี่ยน chat root และ Swipe 100 รอบ ตรวจจำนวน listener ที่ยังทำงานต่อ root หลังแต่ละรอบต้องคงที่ ไม่มี detached view เก่าถูกเก็บใน Map ที่มี strong reference และไม่มี callback เขียนกลับหลังเปลี่ยนแชท
- **R04** แนบภาพก่อนและหลังเปิดของทั้งสองชนิดจากฉาก A01 ผลทดสอบ CLI ผลเทียบ request ข้างต้น รายละเอียดข้อจำกัดและขั้นตอน rollback ใช้เฉพาะแชทสมมติ ห้ามแนบ profile, API key หรือประวัติส่วนตัว

### คำสั่งสำหรับ PR ที่เพิ่มโค้ดแล้ว

```sh
node --test tests/immersive-parser.test.mjs
node --test tests/immersive-runtime.test.mjs tests/immersive-prompt.test.mjs
npm test
node -e "const fs = require('node:fs'); JSON.parse(fs.readFileSync('manifest.json')); JSON.parse(fs.readFileSync('docs/immersive/cases.json'))"
node --input-type=module -e "import fs from 'node:fs'; import { UNIVERSAL_PRESET_FILENAME as file } from './prompts.js'; JSON.parse(fs.readFileSync('presets/' + file))"
```

เพิ่มไฟล์ runtime test ใน IS-03 และ prompt test ตั้งแต่ C01 แล้วขยายใน IS-05 ถึง IS-07 ใช้เฉพาะคำสั่งที่มีไฟล์แล้วในแต่ละ PR สำหรับหน้า `tests/immersive.browser.html` ให้เสิร์ฟจากรากรีโปผ่าน HTTP ในเครื่องแล้วเปิดหน้าทดสอบในเบราว์เซอร์ หน้า fixture ต้องขึ้นจำนวนผ่านและล้มเหลวด้วยตัวเองและมีปุ่มล้างข้อมูลจำลอง ห้ามนับผล fixture เป็นการทดสอบบนโฮสต์จริง

### แบบบันทึกผลใน PR

| งาน / รหัสเคส | โฮสต์และเวอร์ชัน | ผลจริงและหลักฐาน | สถานะ |
|---|---|---|---|
| IS-xx / ระบุรหัส | Node, ST หรือ Tauri พร้อม build | แนบผลหรือขั้นตอนทำซ้ำ | ผ่าน / ไม่ผ่าน / ยังไม่ทดสอบ |

ถ้ายังไม่มีผลจากโฮสต์ในขอบเขต ให้ระบุข้อจำกัดและปิดความสามารถส่วนที่ยังพิสูจน์ไม่ได้ คงการอ่านต้นฉบับเป็นเส้นทางหลักเสมอ
