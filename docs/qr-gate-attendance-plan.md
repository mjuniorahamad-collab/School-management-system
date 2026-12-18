# QR Gate Attendance Plan

> Status: Planning only. Nothing is implemented yet.
>
> Date: 17 December 2026

## 1. Faisla (Decision)

- QR gate attendance **optional** hoga.
- Default **manual attendance** hi rahega. Jo school QR use nahi karna chahe, wo simple manual attendance use kar sakta hai.
- QR mode school level par on/off hoga.
- Parent notification **PWA push** se hogi. Parent ko portal kholna ya refresh nahi karna padega.
- Gate par **ek gate, ek machine**.
- Aik hi card se **entry aur exit dono** honge.
- Parent notification sirf **entry aur exit** par jayegi. Late entry par nahi.

## 2. Research: best setup

School gate QR systems do tarah ke hote hain:

1. **Kiosk mode (recommended):** Gate par ek fixed Android device laga hota hai. Us par school ki app kiosk mode me khuli rehti hai. Student QR dikhata hai, device record karta hai. Koi staff nahi chahiye.
2. **Dedicated QR terminal:** Company ki machine, jis me built-in QR scanner aur screen hoti hai. Ye WiFi/Ethernet se server ko data bhejti hai. Integration mushkil hota hai. Sirf tab aasan hai jab company HTTP API deti ho.

**Hamare liye best:** Fixed Android kiosk device jis me **built-in QR scanner** ho aur 5 inch ya bara screen ho. Us par hamari PWA kiosk mode me chale.

- Cost: takreeban $100-$300.
- Agar school ke paas achha Android tablet pehle se ho: sirf USB/Bluetooth QR scanner $20-$60.

**Research se 3 ahem baatein:**

- Acha system khud decide karta hai scan entry hai ya exit, staff se nahi poochta.
- Internet band ho to device local save kare aur baad me sync kare.
- Gate ki attendance aur class ki attendance alag rehti hain. Gate sirf aane-jaane ka record rakhta hai.

References:

- SmartClass PH: https://www.smartclassph.com/qr-code-attendance-system-for-schools
- SmartClass Kiosk help: https://www.smartclassph.com/help/article/school-gate-qr-kiosk
- ANTE Gate API: https://docs.ante.ph/modules/school/gate-api/api-documentation
- Vguang QR terminal: https://www.vguang.cn/en/products/m300
- SCIVAS QR/RFID terminals: https://scivas.com/cloud-enabled-access-control-terminals/qr-rfid-gates.html
- Moonwell ScoreLab: https://moonwell.com.tr/en/solutions/scorelab-smart-school-and-campus-access-system

## 3. Student ID card

**Front:**

- School ka naam aur logo
- Student ki photo
- Student ka naam
- Class aur section
- Roll number
- Student ID (system ka number)
- Academic session
- Blood group (optional)
- Guardian ka phone (optional)
- Card valid session year

**Back:**

- Bara QR code
- Card number (short code, QR ke neeche)
- School ka address aur phone
- Chhoti line: "Ye card school ki property hai. Gum ho jaye to office ko batayein."

**QR ke andar:** Sirf ek random token. Student ka naam ya phone QR me nahi. Server is token ko student se jodta hai.

- Token cancel ho sakta hai.
- Card gum hone par purana token bekaar, naya token.

**Abhi confirm karna hai:**

- Card par guardian ka phone number rakhna hai ya nahi?

## 4. Card banana aur print karna

App me naya section: **Student ID Cards**.

- Card design ka preview: front aur back.
- Ek button se saare students ke cards ka print sheet bane.
- Card size CR80: 85.6mm x 54mm (PVC card).
- School ke normal card printer se print ho jaye.
- Bahar se professional card bhi banwa sakte hain, QR wahi rahega.
- QR code app khud banayega.
- Card gum hone par staff **Reissue** kare. Purana token cancel, naya QR.
- Print ke waqt list bhi ban sakti hai ke kis-kis ka card print hua.

**Note:** Agar student ki photo system me pehle se hai to wahi use hogi. Nahi to staff photo upload kare.

## 5. Gate machine

- Ek fixed Android kiosk device + built-in QR scanner.
- Kiosk mode me hamari PWA. Staff ki zaroorat nahi.
- Machine ka apna device key. Admin use disable kar sakta hai.
- Internet band ho to scans local save, internet aane par khud sync.

**Kharidne se pehle vendor se poochein:**

- Kya isme built-in QR scanner hai?
- Kya ye WiFi ya Ethernet se internet par jata hai?
- Kya screen par hamari app ya browser chal sakti hai (kiosk mode)?
- Kya power cut par battery backup hai?

**Abhi confirm karna hai:** Gate par school ka Android tablet + alag scanner hoga, ya dedicated kiosk device (built-in scanner)?

## 6. App se connection ka flow

1. Admin app me machine ko **Gate Device** ke tor par register kare. Har device ka apna secret key.
2. Device har scan par code + device key server ko bhejta hai.
3. Server check karta hai:
   - Card token sahi hai?
   - Student is school ka hai?
   - Aaj school day hai?
   - Time kisi window me hai?
   - Duplicate scan nahi?
4. Server gate scan record save karta hai.
5. Attendance update hoti hai. Parent ko push notification jati hai.
6. Screen par result dikhta hai: green "Entry OK", ya red "Invalid card" / "School closed".

**Speed:** 500 students, 40 minute me = har minute 12-13 students. Ek scan 1 second se kam. Ek machine kaafi hai.

## 7. Roz ki timing

- App me **Gate Timing** page.
- Admin ya operator roz subah confirm kare: aaj entry window (misal 7:30-9:00) aur exit window (misal 1:00-3:00).
- Default weekly timing save ho, taake roz dobara na likhna pade. Sirf change ho to badle.
- Window se bahar scan ho to record ho lekin entry/exit mark na ho, aur parent ko notification na jaye.

## 8. Scan rules

- Ek hi card entry aur exit dono ke liye. Server time dekh kar khud decide kare.
- 2 minute ke andar dobara scan ignore.
- Late entry record me LATE mark ho, lekin parent ko push notification na jaye.
- Gate scan se register khud "absent" mark nahi karega. Staff register band/verify karega.
- Sirf gate ka record alag rahega. Class register staff verify karega.

## 9. Parent notification (PWA push)

- Entry par push, exit par push.
- Parent ko app kholna ya refresh nahi karna padega.
- Parent pehli bar "Allow" kare, bas.
- In-app notification bhi saath rahegi (backup).
- Sirf un parents ko jayegi jinka portal account hai.
- Notification par tap karne se app khulega, seedha notification page par.

**Push ka process:**

1. App me `manifest` file aur service worker add hoga.
2. Parent pehli bar "Notifications allow karein" dabayega.
3. Browser ek push token dega. Token server par guardian user ke saath save hoga.
4. Entry/exit scan par server notification save karega aur token par push bhejega (Web Push, VAPID keys).
5. Phone ka browser/service worker push le kar notification bar me dikhata hai.

**Zaroori baatein:**

- Android Chrome par seedha chalta hai. iPhone par Safari me "Add to Home Screen" karna padega (iOS 16.4+).
- Web Push free hai. SMS ya WhatsApp charge nahi.
- Bina permission ke notification bar me kuch nahi aa sakta.
- VAPID keys secrets me rahengi, code me nahi.

## 10. Security aur multi-school

- Har school ka data alag.
- Har device apne school se juda.
- QR me personal data nahi, sirf token.
- Card token cancel ho sakta hai.
- Device key chori ho to admin use disable kar sakta hai.
- Parents ko sirf apne bachon ki notification.

## 11. Kharcha (rough estimate, USD)

| Cheez | Cost |
| --- | --- |
| Gate device (Android kiosk + built-in scanner) | $100-$300 |
| Ya Android tablet + USB/Bluetooth scanner | $20-$60 (tablet alag) |
| PVC cards | $0.50-$2 per card |
| Card printer (agar school me na ho) | $150-$400 |
| Push notification | Free |
| SMS | $0.005-$0.04 per message (abhi zaroorat nahi) |

## 12. Owner/Principal se sawal aur jawab

**S: Ye system kaise kaam karega?**
J: Student ke card par QR hoga. Gate par ek machine lagegi. Student card machine ke samne rakhega. Andar aane par entry, bahar jate waqt exit record hoga. Parent ko phone par notification jayegi.

**S: Staff ki zaroorat hogi?**
J: Nahi. Gate par machine khud kaam karegi. Staff sirf roz timing set karega aur card print karega.

**S: Kitni machine chahiye?**
J: Ek gate ke liye ek machine. Takreeban $100-$300.

**S: Roz timing kaun set karega?**
J: Jo staff school me system chalata hai, ya owner. Roz subah confirm karega. Weekly default bhi save ho jayega.

**S: Late aane wale ka kya hoga?**
J: Record me late likha jayega, lekin parent ko notification nahi jayegi. Ye marzi thi.

**S: Card kahan se banega?**
J: System se hi print hoga. School ke card printer se. Chahe to bahar se bhi banwa sakte hain.

**S: Card gum ho gaya?**
J: App se naya QR banega. Purana card bekaar ho jayega.

**S: Internet band ho gaya to?**
J: Machine scans apne andar save rakhegi. Internet aane par khud bhej degi.

**S: Parent ko notification kaise milegi?**
J: Parent ke phone par app ek bar khol kar "Allow" karega. Uske baad aane-jaane par phone ke notification bar me alert aayega. Alag app download nahi karna.

**S: Kitna kharcha aayega?**
J: Machine $100-$300. Cards $0.50-$2 per card. Printer agar school me ho to $0, warna $150-$400. Push notification free hai.

**S: Kya purana manual attendance chalega?**
J: Haan. School chahe to QR band rakh kar simple manual attendance use kare. Ye optional hai.

**S: Gate attendance se class register kaise banega?**
J: Gate sirf aane-jaane ka record rakhega. Class register staff verify karega. System khud absent mark nahi karega.

**S: Data safe rahega?**
J: Har school ka data alag. QR me sirf code, koi personal info nahi. Device gum ho to disable ho sakta hai.

**S: Kitna time lagega?**
J: Tarteeb: pehle card + QR, phir gate machine + scans, phir push notification, phir card print page.

## 13. Ab bhi confirm karni hain (2 baatein)

1. Gate par machine: school ka Android tablet + alag scanner, ya dedicated kiosk device (built-in scanner)?
2. Card par guardian ka phone number rakhna hai ya nahi?

## 14. Tartib (implementation order)

1. Student card token + card design preview + card print page.
2. Gate device register + daily timing page.
3. Gate scan page (kiosk mode) + scan records + attendance update.
4. PWA manifest + service worker + Web Push (entry aur exit).
5. Report card / register ke saath gate record ka link, agar zaroorat ho.
