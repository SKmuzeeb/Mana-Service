import { describe, expect, it } from 'vitest';
import { another, beyond, called, chat, interrupts, kindOf, pointsBack, languageIn, match, messageIn, starsIn, understand, wantsAgain } from '../../mobile/src/lib/talk.ts';

const said = (s: string) => understand(s, '2027-01-01'); // a Friday
describe('the voice button', () => {
  it('understands bookings in three languages', () => {
    expect(said('Book sofa cleaning tomorrow at 10')).toMatchObject({ wish: 'book', words: ['sofa', 'cleaning'], day: '2027-01-02', time: '10:00' });
    expect(said('book a plumber on Monday at 4 pm')).toMatchObject({ day: '2027-01-04', time: '16:00' });
    expect(said('రేపు ఉదయం 10 గంటలకు సోఫా క్లీనింగ్ బుక్ చేయి')).toMatchObject({ wish: 'book', words: ['sofa', 'clean'], day: '2027-01-02', time: '10:00' });
    expect(said('कल सुबह दस बजे सोफा क्लीनिंग बुक कर दो')).toMatchObject({ wish: 'book', words: ['sofa', 'clean'], day: '2027-01-02', time: '10:00' });
    expect(said('నాకు రెండు కిలోల చికెన్ కావాలి')).toMatchObject({ wish: 'book', words: ['chicken'], quantity: 2 });
  });
  it('understands what to do with a booking', () => {
    for (const [s, wish] of [['cancel my booking', 'cancel'], ['what is my code', 'code'], ['show my bookings', 'bookings'], ['pay for my booking', 'pay'], ['change the time of my booking', 'move'], ['నా బుకింగ్‌లు చూపించు', 'bookings'], ['मेरी बुकिंग कैंसिल करो', 'cancel']]) expect(said(s!).wish).toBe(wish);
  });
  it('answers friendly words, and takes short answers', () => {
    for (const [s, c] of [['Hello', 'hello'], ['హలో', 'hello'], ['नमस्ते', 'hello'], ['hey, how are you?', 'how'], ['who are you', 'who'], ['thank you', 'thanks'], ['yes', 'yes'], ['అవును', 'yes'], ['नहीं', 'no'], ['bye', 'bye'], ['hello book a plumber', null], ['sofa cleaning', null]]) expect([s, chat(s!)]).toEqual([s, c]);
    expect(said('at 10').time).toBe('10:00'); expect(said('at పది').time).toBe('10:00'); expect(said('at 4').time).toBe('16:00'); expect(said('tomorrow').day).toBe('2027-01-02'); expect(said('hello').words).toEqual([]);
  });
  it('does the rest of the app', () => {
    for (const [s, wish] of [['where is my order', 'status'], ['నా ఆర్డర్ ఎక్కడ ఉంది?', 'status'], ['मेरा ऑर्डर कहाँ है?', 'status'], ['call the plumber', 'call'], ['sign out', 'signout'], ['open my basket', 'basket'], ['place the order', 'checkout'], ['go back', 'back'], ['tell them I will be late', 'message'], ['give 5 stars', 'rate'], ['change my location', 'place'], ['my notifications', 'notices'], ['show my addresses', 'addresses'], ['order 1 kg chicken', 'book'], ['నా కోడ్ ఏంటి?', 'code']]) expect([s, said(s!).wish]).toEqual([s, wish]);
    expect([languageIn('speak in Telugu'), languageIn('हिंदी में बोलो'), languageIn('sofa')]).toEqual(['te', 'hi', null]);
    expect([starsIn('give 5 stars'), starsIn('four'), starsIn('౩'), starsIn('४ स्टार'), starsIn('good')]).toEqual([5, 4, 3, 4, null]);
    expect([messageIn('tell them I will be late'), messageIn('send a message to the plumber that the gate is open'), messageIn('send a message')]).toEqual(['I will be late', 'the gate is open', '']);
  });
  it('opens the payment page when asked', () => { for (const s of ['click on pay', 'open the payment page', 'pay now']) expect(understand(s, '2027-01-01').wish).toBe('pay'); });
  it('hears a customer over its own voice', () => {
    const own = 'For Sofa Cleaning, which day and time?';
    for (const s of ['for sofa', 'for sofa cleaning which day and time', 'for sofa cleaning rich day and time']) expect([s, interrupts(beyond(s, own))]).toEqual([s, false]);
    expect(beyond('for sofa cleaning tomorrow at 10', own)).toBe('tomorrow at 10'); expect(beyond('tomorrow at 10', own)).toBe('tomorrow at 10'); expect(interrupts('tomorrow at 10')).toBe(true);
    expect(interrupts(beyond('for sofa stop', own))).toBe(true); expect(interrupts('hmm')).toBe(false); expect(beyond('సోమవారం పది గంటలకు', own)).toBe('సోమవారం పది గంటలకు');
  });
  it('repeats its last answer', () => { for (const s of ['Repeat', 'please repeat that', 'say it again', 'మళ్ళీ చెప్పు', 'फिर से बोलो']) expect([s, wantsAgain(s)]).toEqual([s, true]); for (const s of ['repeat my last order', 'book again', 'yes']) expect(wantsAgain(s)).toBe(false); });
  it('says when something is not listed, and opens what is', async () => {
    const all = ['Sofa cleaning', 'Bathroom deep cleaning', 'Tap repair'].map((name, i) => ({ id: String(i), name })), find = async (w: string) => all.filter((x) => x.name.toLowerCase().includes(w));
    expect(await match(['bathroom', 'cleaning'], find)).toMatchObject({ s: { id: '1' }, sure: true }); expect(await match(['sofa', 'cleaning'], find)).toMatchObject({ s: { id: '0' }, sure: true, partly: false });
    expect(await match(['car', 'cleaning'], find)).toMatchObject({ sure: false, partly: true }); expect(await match(['rocket'], find)).toBeNull();
    for (const [say, wish] of [['go back', 'back'], ['open my bookings', 'bookings'], ['open my account', 'account'], ['open sofa cleaning', 'show']]) expect([say, understand(say!, '2027-01-01').wish]).toEqual([say, wish]);
  });
  it('does what people say in a long talk', () => {
    const w = (s: string) => understand(s, '2027-01-01');
    for (const [s, wish] of [['హోమ్ పేజీ తెరువు', 'home'], ['పేమెంట్ చేయాలి', 'pay'], ['I have a problem with my booking', 'help'], ['add 1 kg tomatoes', 'book'], ['show my orders', 'bookings'], ['मेरी बुकिंग दिखाओ', 'bookings'], ['change my location to Kurnool', 'place'], ['click on pay', 'pay']]) expect([s, w(s!).wish]).toEqual([s, wish]);
    expect(w('search cloning').words).toEqual(['clean']); for (const s of ['change it', 'I want something else', 'not this one', 'వేరేది']) expect([s, another(s)]).toEqual([s, true]); expect(another('change my booking')).toBe(false);
    expect(w('add 1 kg tomatoes')).toMatchObject({ words: ['tomatoes'], quantity: 1 });
    const kinds = [{ name: 'Restaurants' }, { name: 'Plumbing' }, { name: 'Milk & eggs' }, { name: 'Cleaning' }];
    expect(kindOf(['restaurants'], kinds)?.name).toBe('Restaurants'); expect(kindOf(['plumber'], kinds)?.name).toBe('Plumbing'); expect(kindOf(['car', 'cleaning'], kinds)).toBeUndefined(); expect(kindOf([], kinds)).toBeUndefined(); expect(kindOf(['repair'], [{ name: 'Mobile Repair' }, { name: 'Laptop Repair' }])).toBeUndefined();
  });
  it('does not choose for them when many fit', async () => {
    const all = ['Sofa cleaning', 'Carpet cleaning', 'Kitchen deep cleaning', 'Cow milk', 'Buffalo milk'].map((name, i) => ({ id: String(i), name })), find = async (w: string) => all.filter((x) => x.name.toLowerCase().includes(w));
    expect(await match(['cleaning'], find)).toMatchObject({ many: true }); expect(await match(['sofa', 'cleaning'], find)).toMatchObject({ s: { id: '0' }, sure: true, many: false }); expect(await match(['milk'], find)).toMatchObject({ many: false });
    expect(pointsBack('make it 5 o clock instead')).toBe(true); expect(pointsBack('show me something else')).toBe(false);
  });
  it('wakes up only when it is called', () => {
    for (const s of ['hey shaan', 'Hey Shawn', 'హే షాన్', 'हे शान', 'Shaan, are you there?', 'shan are you there', 'షాన్ ఉన్నావా']) expect([s, called(s)]).toEqual([s, '']);
    for (const s of ['hey Sean', 'hey son', 'heyshaan', 'hi shan', 'he Shah', 'hey Siri\nhey Sharn\nhey Shaan', 'హేషాన్', 'హే షా', 'हे शाम', 'hey shaun are you there']) expect([s, called(s)]).toEqual([s, '']);
    for (const s of ['hey what is this\nhey what is the', 'he is soon here', 'the son is here', 'hello sir', 'hi siri']) expect([s, called(s)]).toEqual([s, null]);
    expect(called('Hey Shaan book sofa cleaning tomorrow at 10')).toBe('book sofa cleaning tomorrow at 10'); expect(called('shaan please book a plumber')).toBe('please book a plumber');
    for (const s of ['shaan', 'Shaan.', 'I met shaan yesterday', 'shaan is my friend', 'hey what is this', 'the sun is hot', 'shaandaar', '']) expect([s, called(s)]).toEqual([s, null]);
  });
  it('is sure only when the name has the words', async () => {
    const all = [{ id: '1', name: 'Spinach' }, { id: '2', name: 'Tap repair' }, { id: '3', name: 'AC service' }], find = async (w: string) => (w === 'plumb' || w === 'plumber' ? [all[1]!] : all.filter((x) => x.name.toLowerCase().includes(w)));
    expect(await match(['ac'], find)).toMatchObject({ s: { id: '3' }, sure: true }); expect(await match(['plumber'], find)).toMatchObject({ s: { id: '2' }, sure: false }); expect(await match(['xyz'], find)).toBeNull();
  });
});
