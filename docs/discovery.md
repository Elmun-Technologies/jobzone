# Yolla’da mos ish topish va natijani o‘lchash

## Tavsiyalar

Bosh sahifa ish izlovchi qiziqqan soha, e’lon yangiligi, maosh borligi va tanlangan uy manziligacha masofani hisobga oladi. Qiziqish signallari qurilmada saqlanadi. 14 kunda ularning ta’siri ikki baravar kamayadi. Aniq manzil tavsiyalarni saralash uchun serverga yuborilmaydi.

Vebda 24 ta ochiq e’londan birinchi ekranga 3 ta, keyingi bo‘limga 6 tagacha tanlanadi. Ilovada oxirgi 60 ta ish va rezyumega mos e’lonlardan 8 tagacha tanlanadi. Yaqindagi uchta tanlov hisobga olinadi. Yetarli e’lon bo‘lsa, avvalgi tanlovdagilar qayta chiqmaydi. Birinchi oltitalikda turli ish beruvchilarga va har sohadan ko‘pi bilan ikkita ishga ustunlik beriladi. E’lonlar kam bo‘lsa, bu cheklovlar bosqichma-bosqich yumshaydi.

«Boshqa ishlar» yoki «Boshqa tavsiyalar» yangi tanlov beradi. Sahifa qayta ochilganda yoki 30 daqiqa fonda turganidan so‘ng ham tanlov yangilanadi. Ish kartasidan qaytgan foydalanuvchi oldingi o‘rnidan davom etishi mumkin.

## Qidiruv

Avval [bazani 0148 gacha yangilang](discovery-release.md). Keyin mijozlarni yangilang. Tekshirish uchun bitta ish nomini o‘qituvchi, oqituvchi va ўқитувчи shakllarida qidiring. Uchala holda ro‘yxat, natijalar soni, xarita va saqlangan qidiruv mosligini tekshiring. Ikki so‘zli qidiruvda bir so‘z kompaniya, ikkinchisi lavozim nomida bo‘lishi mumkin. Bu yozuvlar orasidagi moslikni topadi. Kasblar lug‘atida «ўқитувчи», «учитель» va «teacher» bir guruhga kiradi. Lug‘atdan tashqaridagi matn avtomatik tarjima qilinmaydi.

## Nima o‘zgarganini qanday baholaymiz?

Vebda analitika uchun ruxsat berilgan va tegishli xizmatlar sozlangan bo‘lsa, quyidagi hodisalarni kuzating. Har bir ko‘rsatkichni bir xil davrlar, qurilma turi va til bo‘yicha solishtiring. Birinchi haftada qidiruv trafigi va ochiq e’lonlar sonidagi farqlarni ham qayd qiling.

| Savol | Hisoblash |
|---|---|
| Tavsiyadan ish ochishyaptimi? | «discovery_impression» bo‘lgan seanslardan «discovery_open»ga o‘tganlar ulushi. Birinchi ekran (hero) va pastki kartalarni (grid) alohida solishtiring. |
| Boshqa tanlov foydalimi? | «discovery_refresh»dan keyin ish ochilgan seanslar ulushi. Ketma-ket yangilashlar ko‘payib, ish ochish kamayishi sifatsiz tavsiya belgisi bo‘lishi mumkin. |
| Qidiruv javobsiz qolyaptimi? | «search_performed» hodisalarida results qiymati 0 bo‘lganlar ulushi. Faqat so‘z bilan va filtrli qidiruvlarni ajrating. |
| Ish topishga yaqinlashdimi? | «job_apply_click»dan so‘ng shu vakansiya uchun «job_apply_submit» bo‘lgan seanslar ulushi. «bookmark_added» va «saved_search_created»ni alohida ko‘ring. |
| Ish izlovchi qaytdimi? | Ruxsatli analitikada birinchi kun ish ko‘rganlardan 7 kun ichida qaytib boshqa ishni ochgan yoki ariza yuborganlar ulushi. |

Yangi hodisalarga qidiruv matni, telefon raqami yoki uy manzilini qo‘shmang. Qidiruv so‘zi URLda bo‘lishi mumkin. Analitika xizmatining sahifa manzillarini avtomatik yig‘ish sozlamalarini ham tekshiring.

Natijani baholashda muvaffaqiyatli arizalar va mos ish topish vaqtini birga kuzating. Vaqtning qisqarishi ham yaxshi natija bo‘lishi mumkin. Telefonlarda ovozsiz rejim, tebranish o‘chirilishi, tizimdagi harakatni kamaytirish sozlamasi va sekin tarmoq holatini sinang. Takroriy ariza, xato va qoralama uchun muvaffaqiyat signali chiqmasligini tekshiring.
