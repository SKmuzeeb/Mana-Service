import { Mail, MapPin, Phone } from '@/components/pictures';
import { useI18n, useT } from '@/lib/i18n';
import { useConfig, useTitle } from '~/lib/site';

type Text = { title: string; parts: [string, string][] };
type Name = 'terms' | 'refunds' | 'privacy';
const TEXT: Record<string, Record<Name, Text>> = {
  en: {
    terms: { title: 'Terms and conditions', parts: [
      ['What we do', 'We help you book people for work at home, such as cleaning, repairs and house help. We call the people nearest to you, and the first one free takes the job.'],
      ['Booking', 'A booking is a request until we confirm it. Please give the right address and phone number, and be at home, or have someone there, at the time you chose.'],
      ['Prices', 'Prices are in rupees. A starting price can change after we see the work. We tell you the new price first, and you decide whether to go ahead.'],
      ['Payment', 'Some services ask for a small advance through Cashfree when you book. It is part of your final bill, not extra. You pay the rest online once the work has started. You then get a code, and the job is finished only when you give it. We never see or keep your card or UPI PIN.'],
      ['Your account', 'Keep your password private. We may close accounts that are used for false bookings or to harm others.'],
      ['Problems', 'If something is not right, open the booking and choose "Report a problem", or contact us.'] ] },
    refunds: { title: 'Refunds and cancellations', parts: [
      ['Cancelling', 'You can cancel in My bookings before the work starts. The page of each service says how late you can cancel for free, and whether a late fee applies.'],
      ['If we cancel', 'If we cannot take your booking, or nobody can come, you get back everything you paid, including the advance.'],
      ['If you cancel', 'You get back what you paid, less the late cancellation fee if one applies. The fee is shown before you confirm.'],
      ['If the work was not good', 'Open the finished booking and tap "Ask for a free redo" before the date shown there. We do the work again for free. You can also use "Report a problem". We look at it and correct the work or refund a fair part of the price.'],
      ['How refunds are paid', 'Refunds go back to the card, bank account or UPI you paid with. Banks usually take 5 to 7 working days after we send the refund.'] ] },
    privacy: { title: 'Privacy', parts: [
      ['What we keep', 'Your name, email, phone number, address, and the bookings, messages and reviews you make. The person who works for you can add photos of the work, before and after. They ask you first. Only you, they and our office see them, and we delete them after 90 days.'],
      ['Why', 'To arrange your visits, answer you and keep a record of payments. We do not sell your details.'],
      ['Who sees it', 'The person who does your job sees your name, address and phone number only while the job is open. Cashfree receives your name, phone number and the amount when you pay online.'],
      ['Location', 'If you allow it, the app uses your location while it is open to find your place. When you add your exact spot to a saved address or a booking, we keep it with that address and booking, so that the person who comes can find you. We do not take your location when the app is closed. You can also choose your place yourself without allowing location.'],
      ['If you work with us', 'We keep the work you do, your areas, hours and earnings, proof of identity if our office asks for it, and the bank account or UPI ID we pay you on. Identity and account numbers are stored encrypted. If you share your location, we keep your last position while the app is open, so that the nearest jobs reach you first. Customers see your name, photo and rating, and your phone number during the job.'],
      ['Your phone and safety', 'We keep a code for your phone so that we can send you notifications, which travel through Google. To keep sign-in safe, we keep your IP address and type of phone. If something in the app breaks, a report comes to us. If you sign in with Google, Google gives us your name and email. Everything is sent over a secure connection.'],
      ['Your choice', 'You can change your details in your account. You can also delete your account there. We may have to keep payment records as the law requires.'] ] },
  },
  te: {
    terms: { title: 'రూల్స్ (Terms)', parts: [
      ['మేము ఏం చేస్తాం', 'క్లీనింగ్, రిపేర్లు, ఇంటి పనుల కోసం మనుషులను బుక్ చేసుకోవడానికి హెల్ప్ చేస్తాం. మీకు దగ్గర్లో ఉన్నవారికి కాల్ చేస్తాం. ముందు ఖాళీగా ఉన్నవారు పని తీసుకుంటారు.'],
      ['బుకింగ్', 'మేము కన్ఫర్మ్ చేసే వరకు బుకింగ్ ఒక రిక్వెస్ట్ మాత్రమే. సరైన అడ్రస్, ఫోన్ నంబర్ ఇవ్వండి. మీరు ఎంచుకున్న టైమ్‌కు మీరు లేదా మీ వాళ్లు ఇంట్లో ఉండాలి.'],
      ['ధరలు', 'ధరలు రూపాయల్లో ఉంటాయి. పని చూశాక మొదట చూపిన ధర మారవచ్చు. కొత్త ధర ముందే చెప్తాం. పని చేయించాలా వద్దా అనేది మీ ఇష్టం.'],
      ['పేమెంట్', 'కొన్ని సర్వీసులకు బుక్ చేసేటప్పుడు Cashfree ద్వారా చిన్న అడ్వాన్స్ పే చేయాలి. అది ఎక్స్‌ట్రా కాదు, మీ బిల్లులోనే తగ్గుతుంది. మిగిలింది పని మొదలయ్యాక ఆన్‌లైన్‌లో పే చేస్తారు. అప్పుడు మీకు ఒక కోడ్ వస్తుంది. మీరు ఆ కోడ్ చెప్పాకే పని పూర్తవుతుంది. మీ కార్డ్ వివరాలు, UPI PIN మాకు కనిపించవు, మేము దాచుకోము.'],
      ['మీ అకౌంట్', 'మీ పాస్‌వర్డ్ ఎవరికీ చెప్పకండి. తప్పుడు బుకింగ్‌లు చేసే లేదా వేరే వాళ్లకు హాని చేసే అకౌంట్లను మేము క్లోజ్ చేయవచ్చు.'],
      ['ప్రాబ్లం వస్తే', 'ఏదైనా సరిగా లేకపోతే, బుకింగ్ ఓపెన్ చేసి "ప్రాబ్లం చెప్పండి" నొక్కండి, లేదా మమ్మల్ని కాంటాక్ట్ చేయండి.'] ] },
    refunds: { title: 'రీఫండ్, క్యాన్సిల్ రూల్స్', parts: [
      ['క్యాన్సిల్ చేయడం', 'పని మొదలయ్యే ముందు "నా బుకింగ్‌లు"లో క్యాన్సిల్ చేయవచ్చు. ఎప్పటి వరకు ఫ్రీగా క్యాన్సిల్ చేయవచ్చో, లేటుగా చేస్తే ఫీజు ఉందో లేదో ప్రతి సర్వీస్ పేజీలో ఉంటుంది.'],
      ['మేము క్యాన్సిల్ చేస్తే', 'మేము మీ బుకింగ్ తీసుకోలేకపోయినా, ఎవరూ రాలేకపోయినా, అడ్వాన్స్‌తో సహా మీరు పే చేసిన డబ్బు మొత్తం తిరిగి ఇస్తాం.'],
      ['మీరు క్యాన్సిల్ చేస్తే', 'లేటు ఫీజు ఉంటే అది తగ్గించి, మిగిలింది తిరిగి ఇస్తాం. మీరు కన్ఫర్మ్ చేసే ముందే ఆ ఫీజు చూపిస్తాం.'],
      ['పని బాగా లేకపోతే', 'బుకింగ్‌లో "ప్రాబ్లం చెప్పండి" నొక్కి మాకు చెప్పండి. మేము చూసి పనిని సరిచేస్తాం, లేదా ధరలో సరైన భాగం తిరిగి ఇస్తాం. పూర్తయిన బుకింగ్‌లో చూపిన తేదీ లోపు "ఫ్రీగా మళ్లీ చేయమని అడగండి" నొక్కితే, ఆ పనిని ఫ్రీగా మళ్లీ చేస్తాం.'],
      ['డబ్బు తిరిగి ఎలా వస్తుంది', 'మీరు పే చేసిన కార్డ్, బ్యాంక్ అకౌంట్ లేదా UPIకే డబ్బు తిరిగి వస్తుంది. మేము పంపాక బ్యాంకులకు మామూలుగా 5 నుంచి 7 పని రోజులు పడుతుంది.'] ] },
    privacy: { title: 'ప్రైవసీ', parts: [
      ['మేము ఉంచుకునేవి', 'మీ పేరు, ఈమెయిల్, ఫోన్ నంబర్, అడ్రస్, మీ బుకింగ్‌లు, మెసేజ్‌లు, రివ్యూలు. పని చేసే వ్యక్తి మిమ్మల్ని అడిగి, పనికి ముందు, తర్వాత ఫోటోలు తీయవచ్చు. వాటిని మీరు, వారు, మా ఆఫీస్ మాత్రమే చూస్తారు. 90 రోజుల తర్వాత వాటిని డిలీట్ చేస్తాం.'],
      ['ఎందుకు', 'మీ పనులకు మనుషులను పంపడానికి, మీకు జవాబు ఇవ్వడానికి, పేమెంట్ల రికార్డు ఉంచడానికి. మీ వివరాలు మేము అమ్మము.'],
      ['ఎవరు చూస్తారు', 'మీ పని చేసే వ్యక్తికి, ఆ పని పూర్తయ్యే వరకే మీ పేరు, అడ్రస్, ఫోన్ నంబర్ కనిపిస్తాయి. ఆన్‌లైన్‌లో పే చేస్తే మీ పేరు, ఫోన్ నంబర్, ఎంత డబ్బు అనేది Cashfreeకు వెళ్తాయి.'],
      ['లొకేషన్', 'మీరు పర్మిషన్ ఇస్తే, యాప్ ఓపెన్‌గా ఉన్నప్పుడు మీ ఊరు తెలుసుకోవడానికి లొకేషన్ వాడతాం. అడ్రస్ సేవ్ చేసేటప్పుడు లేదా బుక్ చేసేటప్పుడు మీరు ఉన్న చోటు జోడిస్తే, పని చేసే వ్యక్తి మీ దగ్గరికి రావడానికి దాన్ని ఆ అడ్రస్‌తో, బుకింగ్‌తో ఉంచుకుంటాం. యాప్ క్లోజ్ చేసి ఉంటే లొకేషన్ తీసుకోము. పర్మిషన్ ఇవ్వకుండా మీ ఊరిని మీరే ఎంచుకోవచ్చు.'],
      ['మాతో పని చేసేవారికి', 'మీరు చేసే పని, ఏరియా, టైమ్, సంపాదన, ఐడీ ప్రూఫ్ (ఆఫీస్ అడిగితే), డబ్బు పంపడానికి బ్యాంక్ అకౌంట్ లేదా UPI ID ఉంచుకుంటాం. ఐడీ, అకౌంట్ నంబర్లను ఎన్‌క్రిప్ట్ చేసి ఉంచుతాం. మీరు లొకేషన్ షేర్ చేస్తే, దగ్గరి పని ముందు మీకు రావడానికి యాప్ ఓపెన్‌గా ఉన్నప్పుడు మీరు చివరిగా ఉన్న చోటు ఉంచుకుంటాం. కస్టమర్లకు మీ పేరు, ఫోటో, రేటింగ్, పని జరిగేటప్పుడు ఫోన్ నంబర్ కనిపిస్తాయి.'],
      ['ఫోన్, సేఫ్టీ', 'నోటిఫికేషన్లు పంపడానికి మీ ఫోన్‌కు ఒక కోడ్ ఉంచుకుంటాం. అవి Google సర్వీస్ ద్వారా వస్తాయి. సైన్ ఇన్ సేఫ్‌గా ఉండడానికి IP అడ్రస్, ఫోన్ రకం ఉంచుకుంటాం. యాప్‌లో ప్రాబ్లమ్ వస్తే దాని రిపోర్ట్ మాకు వస్తుంది. Googleతో సైన్ ఇన్ చేస్తే, మీ పేరు, ఈమెయిల్ Google మాకు ఇస్తుంది. వివరాలన్నీ సేఫ్ కనెక్షన్ ద్వారానే వెళ్తాయి.'],
      ['మీ ఇష్టం', 'మీ అకౌంట్‌లో వివరాలు మార్చుకోవచ్చు. అక్కడే అకౌంట్ డిలీట్ కూడా చేయవచ్చు. చట్టం ప్రకారం పేమెంట్ రికార్డులు ఉంచాల్సి రావచ్చు.'] ] },
  },
  hi: {
    terms: { title: 'नियम और शर्तें', parts: [
      ['हम क्या करते हैं', 'सफ़ाई, मरम्मत और घर के काम के लिए लोगों को बुक करने में हम आपकी मदद करते हैं। हम आपके सबसे पास के लोगों को बुलाते हैं, और जो पहले खाली हो वह काम लेता है।'],
      ['बुकिंग', 'जब तक हम पक्का न करें, बुकिंग केवल एक रिक्वेस्ट है। सही पता और फ़ोन नंबर दें। चुने हुए समय पर आप या आपका कोई व्यक्ति घर पर रहे।'],
      ['कीमतें', 'कीमतें रुपये में हैं। काम देखने के बाद शुरुआती कीमत बदल सकती है। नई कीमत हम पहले बताते हैं, आगे बढ़ना है या नहीं यह आप तय करते हैं।'],
      ['पेमेंट', 'कुछ सेवाओं में बुक करते समय Cashfree से थोड़ा एडवांस देना होता है। यह आपके आख़िरी बिल का हिस्सा है, अलग से नहीं। बाकी पैसा काम शुरू होने के बाद ऑनलाइन देते हैं। तब आपको एक कोड मिलता है, और आपके कोड देने पर ही काम पूरा होता है। आपका कार्ड या UPI PIN हम न देखते हैं, न रखते हैं।'],
      ['आपका खाता', 'अपना पासवर्ड किसी को न बताएँ। झूठी बुकिंग या दूसरों को नुकसान पहुँचाने वाले खाते हम बंद कर सकते हैं।'],
      ['समस्या', 'कुछ ठीक न हो तो बुकिंग खोलकर "समस्या बताएं" चुनें, या हमसे संपर्क करें।'] ] },
    refunds: { title: 'रिफ़ंड और रद्द करना', parts: [
      ['रद्द करना', 'काम शुरू होने से पहले आप मेरी बुकिंग में जाकर रद्द कर सकते हैं। कब तक मुफ़्त रद्द कर सकते हैं और देर की फ़ीस है या नहीं, यह हर सेवा के पेज पर लिखा है।'],
      ['अगर हम रद्द करें', 'अगर हम बुकिंग न ले पाएँ या कोई न आ सके, तो एडवांस सहित आपका दिया पूरा पैसा वापस मिलता है।'],
      ['अगर आप रद्द करें', 'देर से रद्द करने की फ़ीस हो तो उसे घटाकर बाकी पैसा वापस मिलता है। पक्का करने से पहले फ़ीस दिखाई जाती है।'],
      ['अगर काम ठीक न हो', 'बुकिंग में "समस्या बताएं" से हमें बताएँ। हम देखकर काम ठीक करते हैं या कीमत का सही हिस्सा लौटाते हैं। पूरी हुई बुकिंग में दिखाई तारीख से पहले "मुफ़्त में दोबारा काम माँगें" दबाएँ, तो हम वह काम मुफ़्त में दोबारा करते हैं।'],
      ['रिफ़ंड कैसे मिलता है', 'पैसा उसी कार्ड, बैंक खाते या UPI में लौटता है जिससे आपने दिया था। हमारे भेजने के बाद बैंक को आम तौर पर 5 से 7 कामकाजी दिन लगते हैं।'] ] },
    privacy: { title: 'प्राइवेसी', parts: [
      ['हम क्या रखते हैं', 'आपका नाम, ईमेल, फ़ोन नंबर, पता, और आपकी बुकिंग, मैसेज और रिव्यू। काम करने वाला व्यक्ति आपसे पूछकर काम से पहले और बाद की फ़ोटो जोड़ सकता है। उन्हें केवल आप, वह और हमारा ऑफ़िस देखते हैं, और हम उन्हें 90 दिन बाद हटा देते हैं।'],
      ['क्यों', 'आपका काम तय करने, आपको जवाब देने और पेमेंट का रिकॉर्ड रखने के लिए। हम आपकी जानकारी नहीं बेचते।'],
      ['कौन देखता है', 'काम करने वाले व्यक्ति को आपका नाम, पता और फ़ोन नंबर केवल काम चलने तक दिखता है। ऑनलाइन पेमेंट पर आपका नाम, फ़ोन नंबर और रकम Cashfree को जाती है।'],
      ['लोकेशन', 'अगर आप इजाज़त देते हैं, तो ऐप खुला रहने पर आपकी जगह ढूँढने के लिए लोकेशन का इस्तेमाल होता है। पता सेव करते समय या बुकिंग करते समय आप सही जगह जोड़ते हैं, तो काम करने वाला आप तक पहुँच सके इसलिए हम उसे उस पते और बुकिंग के साथ रखते हैं। ऐप बंद होने पर हम लोकेशन नहीं लेते। आप बिना इजाज़त दिए भी अपनी जगह खुद चुन सकते हैं।'],
      ['हमारे साथ काम करने वालों के लिए', 'हम आपका काम, इलाका, समय, कमाई, पहचान का सबूत (अगर ऑफ़िस माँगे) और पैसे भेजने के लिए बैंक खाता या UPI ID रखते हैं। पहचान और खाते के नंबर एन्क्रिप्ट करके रखे जाते हैं। आप लोकेशन शेयर करें, तो ऐप खुला रहने पर हम आपकी आखिरी जगह रखते हैं, ताकि पास का काम पहले आपको मिले। ग्राहक आपका नाम, फ़ोटो, रेटिंग और काम के दौरान फ़ोन नंबर देखते हैं।'],
      ['फ़ोन और सुरक्षा', 'नोटिफिकेशन भेजने के लिए हम आपके फ़ोन का एक कोड रखते हैं, जो Google की सेवा से जाता है। साइन इन सुरक्षित रखने के लिए IP एड्रेस और फ़ोन का प्रकार, और ऐप में गड़बड़ी होने पर उसकी रिपोर्ट रखते हैं। Google से साइन इन करने पर Google हमें आपका नाम और ईमेल देता है। सारी जानकारी सुरक्षित कनेक्शन से भेजी जाती है।'],
      ['आपकी पसंद', 'आप अपने खाते में जानकारी बदल सकते हैं। वहीं आप अपना खाता हटा भी सकते हैं। कानून के अनुसार पेमेंट के रिकॉर्ड रखने पड़ सकते हैं।'] ] },
  },
};

export function PolicyPage({ name }: { name: Name }) {
  const { lang } = useI18n(), p = (TEXT[lang] ?? TEXT.en!)[name];
  useTitle(p.title);
  return <article className="wrap max-w-3xl pt-8"><h1 className="text-[28px] font-semibold tracking-tight md:text-[34px]">{p.title}</h1>
    <div className="mt-8 space-y-7">{p.parts.map(([h, x]) => <section key={h}><h2 className="text-lg font-semibold">{h}</h2><p className="mt-1.5 max-w-[68ch] leading-relaxed text-ink/90">{x}</p></section>)}</div><Contact /></article>;
}
function Contact({ first }: { first?: boolean }) {
  const t = useT(), c = useConfig(), H = first ? 'h1' : 'h2';
  if (!c || (!first && !c.supportPhone && !c.supportEmail && !c.address)) return null;
  const row = 'flex items-start gap-3', icon = 'mt-1 size-4 shrink-0 text-brand';
  return <section className={first ? '' : 'mt-10 rounded-panel border p-6'}><H className={first ? 'text-[28px] font-semibold tracking-tight md:text-[34px]' : 'text-lg font-semibold'}>{t('Contact us')}</H><p className="mt-1 text-muted">{c.businessName}</p>
    <div className="mt-4 space-y-3">{c.supportPhone && <p className={row}><Phone className={icon} /><a className="hover:text-brand" href={`tel:${c.supportPhone}`}>{c.supportPhone}</a></p>}{c.supportEmail && <p className={row}><Mail className={icon} /><a className="break-all hover:text-brand" href={`mailto:${c.supportEmail}`}>{c.supportEmail}</a></p>}{c.address && <p className={row}><MapPin className={icon} /><span className="whitespace-pre-line">{c.address}</span></p>}</div>
    <p className="mt-5 text-sm text-muted">{t('About a booking? Open it in My bookings and send a message there. We answer faster.')}</p></section>;
}
export function ContactPage() { const t = useT(); useTitle(t('Contact us')); return <div className="wrap max-w-3xl pt-8"><Contact first /></div>; }
