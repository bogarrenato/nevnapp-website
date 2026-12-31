# Mozgás

- Egyetlen vezérmozgás van: a papír. A `src/scripts/paper.ts` szövetszerű rácsot számol (14×19 mező, másodpercenként 120 lépés), a felső él pontonként szakad el.
- Minden más ugyanazzal a lassulással mozog: `cubic-bezier(0.16, 1, 0.3, 1)`.
- A telefon kiemelkedését a böngésző saját görgetés-animációja viszi, script nélkül.
- Csökkentett mozgásnál, script nélkül és WebGL2 nélkül teljes értékű állókép vagy lapos lap jelenik meg.
- Hang csak kérésre szól, a gép állítja elő, nincs hangfájl.

# Kinézet

- Betű: Gloock (nevek, számok, címek) és Hanken Grotesk (szöveg).
- Szín: meleg papírfehér, mély tinta. Az ibolya (#6e5bff) csak ott van, ahol történik valami.
- Este ugyanaz a fal lámpafényben. A látogató órája dönt, a mentett választás erősebb.
- A fal és a naptár fényképszerű kép szöveg nélkül; minden betűt a kód ír rá.
