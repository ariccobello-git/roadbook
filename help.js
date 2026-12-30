/* Aiuto e domande frequenti: risposte in italiano e inglese, divise per soci, direttivo e amministrazione, con ricerca */
(function () {
  'use strict';
  var RB = window.RB, h = RB.h, t = RB.t;

  /* ogni voce: [domanda, risposta], ciascuna in [it, en] */
  var FAQ = {
    soci: [
      [["Come entro nell'app?", "How do I sign in?"],
        ["Apri il link dell'invito che ti ha mandato il direttivo: entri subito. In alternativa scrivi il codice di accesso di 8 caratteri nella schermata iniziale.", "Open the invite link the board sent you and you're in. Or type your 8-character access code on the start screen."]],
      [["Ho perso il codice di accesso", "I lost my access code"],
        ["Se sei già dentro lo trovi in Profilo → Il mio codice. Altrimenti chiedi al direttivo: ti rimanda l'invito su WhatsApp.", "If you're signed in, find it under Profile → My code. Otherwise ask the board to resend the WhatsApp invite."]],
      [["Come metto l'app sulla schermata Home?", "How do I add the app to my Home Screen?"],
        ["È gratis e non serve nessuno store. Tocca «Come installare l'app» qui sopra: ci sono i passi per iPhone e Android.", "It's free and needs no app store. Tap \"How to install the app\" above for the iPhone and Android steps."]],
      [["Non mi arrivano le notifiche", "I don't get notifications"],
        ["L'app chiede di attivarle al primo accesso; se hai toccato «Più tardi» vai in Profilo → Notifiche e attivale, poi tocca «Prova». Su iPhone funzionano solo se apri l'app dall'icona sulla Home. Controlla anche che il telefono non sia in Non disturbare o Full immersion.", "The app asks you to turn them on the first time you sign in; if you tapped Later, go to Profile → Notifications, turn them on and tap \"Test\". On iPhone they only work when you open the app from the Home Screen icon. Also check Do Not Disturb or Focus."]],
      [["Come mi iscrivo a un Run?", "How do I sign up for a Run?"],
        ["Nella scheda Run apri il Run e tocca «Ci sono». Se porti un passeggero lo aggiungi con un tocco. Dopo la data «Iscrizioni entro» la tua richiesta va approvata dal direttivo.", "In the Runs tab open the Run and tap \"I'm in\". Add a passenger with one tap. After the \"Sign up by\" date your request needs board approval."]],
      [["Come mi cancello da un Run?", "How do I cancel my sign-up?"],
        ["Apri il Run e cambia la risposta. Se le iscrizioni sono già chiuse, l'annullamento parte come richiesta al direttivo.", "Open the Run and change your answer. If sign-ups are closed, the cancellation goes to the board as a request."]],
      [["Come pago la quota?", "How do I pay the fee?"],
        ["Nella scheda Quote trovi quanto devi e come pagare. Dopo il bonifico puoi allegare la distinta in PDF: il tesoriere la verifica prima.", "The Fees tab shows what you owe and how to pay. After a bank transfer you can attach the receipt as a PDF so the treasurer checks it faster."]],
      [["A cosa serve il pulsante Emergenza?", "What is the Emergency button for?"],
        ["Manda agli incaricati la tua posizione e il tipo di problema: moto, salute tua o di un altro. I numeri di soccorso si chiamano solo toccandoli. Funziona anche dalla schermata iniziale, senza accesso.", "It sends your position and the kind of problem (bike, your health or someone else's) to the team. Emergency numbers only dial when you tap them. It also works from the start screen without signing in."]],
      [["Cosa sono i Dati per le emergenze?", "What are the Emergency details?"],
        ["In Profilo → Dati per le emergenze puoi salvare le informazioni utili ai soccorsi. Le vedono solo gli incaricati delle emergenze e puoi cancellarle quando vuoi.", "Under Profile → Emergency details you can save information useful to rescuers. Only the emergency team sees it and you can delete it any time."]],
      [["Mi sono perso durante il giro: cosa faccio?", "I got separated from the group: what do I do?"],
        ["Fermati in un posto sicuro, tocca Emergenza → «Mi sono perso». Se il Run a cui sei iscritto è partito, il capogruppo o il safety ti chiamano e ti mandano la sosta dove ritrovare il gruppo: tocca «Naviga e condividi con il capogruppo», Google Maps ti guida e lui ti segue in diretta. Senza un Run partito la tua posizione arriva all'organizzazione, che ti richiama.", "Stop somewhere safe and tap Emergency → \"I'm lost\". If the Run you signed up for has started, the road captain or the safety rider will call you and send the stop where you'll meet the group: tap \"Navigate and share with the road captain\", Google Maps guides you and they follow you live. Without a started Run, your position goes to the organisers, who call you back."]],
      [["Come funziona l'Intercom?", "How does the Intercom work?"],
        ["È riservato all'Organizzazione. Dalla Home tocca Intercom, poi chi vuoi chiamare: Tutti, Direttore, Safety o Head RC. Con «Scegli chi chiamare» selezioni le persone a mano: squilla solo a loro e solo loro sentono. Puoi salvare fino a 4 scelte come preferiti, che trovi anche nella Modalità Giro. Si apre il microfono e gli altri vedono «Rispondi»; ad app chiusa ricevono una notifica solo se l'hanno attivata: in Home un riquadro lo ricorda, e quando chiami vedi chi non la riceve. Ritocca lo stesso pulsante per chiudere il microfono. Durante un Run chiami i suoi partecipanti, altrimenti tutta l'Organizzazione, fino a 20 persone. Fuori dal Run si chiude da solo dopo un minuto di silenzio, o dopo due se nessuno risponde. La voce è cifrata da telefono a telefono e non viene registrata; è vietato registrarla con altri mezzi. Per parlare tieni RoadBook aperta; in moto entra prima di partire.", "It is for the organisers only. From Home tap Intercom, then who to call: Everyone, Director, Safety or Head RC. With \"Choose who to call\" you pick people by hand: only they get the call and only they can hear. You can save up to 4 choices as favourites, which also appear in Ride Mode. Your mic opens and the others see \"Answer\"; with the app closed they get a notification only if they turned it on: a box on the Home screen reminds them, and when you call you see who won't get it. Tap the same button again to close the mic. During a Run you call its participants, otherwise all the organisers, up to 20 people. Outside a Run it closes by itself after a minute of silence, or two if nobody answers. Your voice is encrypted from phone to phone and never recorded; recording it by other means is forbidden. Keep RoadBook open to talk; on the bike, join before you leave."]],
      [["Posso usare l'app mentre guido?", "Can I use the app while riding?"],
        ["No. L'app si usa da fermi. Durante il giro lavora da sola e ti avvisa con le notifiche: partenza, «Si riparte» ed emergenze.", "No. Use the app only when stopped. During the ride it works on its own and alerts you with notifications: start, \"Restart\" and emergencies."]],
      [["Cosa vuol dire «Condividi la mia posizione»?", "What does \"Share my position\" do?"],
        ["Durante il Run gli organizzatori vedono dove sei sulla mappa del gruppo. Funziona finché l'app resta aperta; si spegne da sola a fine giro.", "During the Run the organisers see you on the group map. It works while the app stays open and turns off by itself after the ride."]],
      [["Cos'è «Si riparte»?", "What is \"Restart\"?"],
        ["Durante una sosta il capogruppo avvisa quando si riparte: ricevi una notifica anche con il telefono in tasca.", "During a stop the road captain announces when the group moves on: you get a notification even with the phone in your pocket."]],
      [["A cosa serve la Tessera digitale?", "What is the Digital card for?"],
        ["Tocca «Il mio QR» in cima alla Home: si apre la tessera con il QR, al ritrovo la mostri e il check-in è fatto.", "Tap \"My QR\" at the top of Home: your card with the QR opens; show it at the meeting point and you're checked in."]],
      [["Come vedo se ho pagato la quota associativa?", "How do I see if I've paid my membership fee?"],
        ["Nella scheda Quote, in alto, c'è la quota associativa dell'anno: «Pagata il …» oppure «Da pagare». La trovi anche in Profilo.", "In the Fees tab, at the top, there's this year's membership fee: \"Paid on …\" or \"To pay\". It's also under Profile."]],
      [["Dove vedo quanti Run ho fatto e quanto ho speso?", "Where do I see how many Runs I've done and what I've spent?"],
        ["Profilo → Il mio report: Run fatti, chilometri e spese divise tra quote associative, pernottamenti e Run, anno per anno o in totale.", "Profile → My report: Runs done, kilometres and spending split into membership fees, overnight stays and Runs, by year or in total."]],
      [["Come cambio lingua, colore o tema scuro?", "How do I change language, colour or dark mode?"],
        ["In Profilo → Impostazioni scegli lingua, uno degli 8 colori, aspetto chiaro, scuro o automatico, e i suoni.", "Under Profile → Settings pick the language, one of 8 colours, light, dark or automatic appearance, and sounds."]]
    ],
    dir: [
      [["Cos'è la Modalità Giro?", "What is Ride mode?"],
        ["È riservata all'Organizzazione. Alla partenza del Run, se hai risposto «Ci sono», si apre da sola una schermata con le tappe, Google Maps e SOS. La prossima tappa avanza con le soste del gruppo; per correggerla tocca il cartello delle tappe. Con «Esci dal giro» torni all'app e la riapri quando vuoi dalla Home. Usa il telefono solo da fermo.", "It is for the Organisation only. When the Run starts, if you answered \"I'm in\", a screen with the stops, Google Maps and SOS opens by itself. The next stop moves on with the group's stops; to correct it, tap the stops sign. \"Exit ride\" takes you back to the app and you can reopen it from Home at any time. Use your phone only when stopped."]],
      [["Come creo un Run?", "How do I create a Run?"],
        ["Gestione → Nuovo Run, oppure il + nella scheda Run. Puoi copiare l'ultimo Run o partire da zero. «Salva bozza» lo tiene nascosto ai soci; «Pubblica», in fondo, lo rende visibile e l'app propone di avvisare il gruppo WhatsApp.", "Manage → New run, or the + in the Runs tab. Copy the last Run or start from scratch. \"Save draft\" keeps it hidden from members; \"Publish\", at the bottom, makes it visible and the app offers to tell the WhatsApp group."]],
      [["Ho chiuso l'app mentre scrivevo un Run: ho perso tutto?", "I closed the app while writing a Run: is it lost?"],
        ["No. Ciò che scrivi (nuovo Run, procedura guidata, modifiche, avvisi) si salva da solo sul telefono. Alla riapertura la Home ti chiede se riprendere; le bozze stanno anche in cima alla scheda Run. Spariscono quando pubblichi o tocchi «Scarta».", "No. What you type (new Run, guided setup, edits, announcements) is saved automatically on the phone. When you reopen, Home asks whether to resume; drafts are also at the top of the Runs tab. They disappear when you publish or tap \"Discard\"."]],
      [["Posso creare un Run dal programma scritto?", "Can I create a Run from a written program?"],
        ["Sì. In Nuovo Run tocca «Incolla programma» e incolla il testo, per esempio il messaggio WhatsApp, oppure scegli un file Excel o Word. L'app compila i dati sicuri, evidenzia in arancione quelli da completare e salva il Run in bozza: i soci lo vedono solo quando tocchi «Pubblica». Controlla sempre i luoghi trovati sulla mappa.", "Yes. In New run tap \"Paste the program\" and paste the text, for example the WhatsApp message, or choose an Excel or Word file. The app fills in what's certain, highlights in orange what's missing and keeps the Run as a draft: members only see it once you tap \"Publish\". Always check the places found on the map."]],
      [["Come trovo un ristorante o un albergo per una tappa?", "How do I find a restaurant or hotel for a stop?"],
        ["Nella scelta del luogo tocca prima cosa cerchi (Ristorante, Albergo, Area di servizio…), poi scrivi dove (es. Ladispoli) e premi Cerca: l'elenco parte dal più vicino al centro. Se conosci già il posto non toccare il tipo e scrivi nome o indirizzo. Se non lo trovi, in fondo c'è «Scegli sulla mappa».", "When choosing a place, first tap what you're looking for (Restaurant, Hotel, Service area…), then type where (e.g. Ladispoli) and tap Search: the list starts from the nearest to the centre. If you already know the place, skip the type and type its name or address. If you can't find it, \"Pick it on the map\" is at the bottom."]],
      [["Come aggiungo, sposto o elimino una tappa?", "How do I add, move or delete a stop?"],
        ["Nel Run il percorso è una linea dal ritrovo all'arrivo. «Aggiungi tappa» apre subito la ricerca del luogo. Tocca una tappa per cambiare luogo, orario o giorno, o per eliminarla: un avviso in alto permette di annullare. Per cambiare l'ordine tocca «Riordina» e usa le frecce; ritrovo e arrivo restano fissi.", "In the Run the route is a line from meeting point to arrival. \"Add stop\" opens the place search right away. Tap a stop to change its place, time or day, or to delete it: a message at the top lets you undo. To change the order tap \"Reorder\" and use the arrows; meeting point and arrival stay fixed."]],
      [["Come invito i soci a un Run?", "How do I invite members to a Run?"],
        ["Apri il Run → «Invita al Run»: c'è il link, il QR e «Invia sul gruppo WhatsApp». Chi apre il link arriva direttamente sul Run.", "Open the Run → \"Invite to the Run\": there's the link, the QR and \"Send to the WhatsApp group\". Whoever opens the link lands right on the Run."]],
      [["Come mando un avviso a tutti?", "How do I send an announcement to everyone?"],
        ["Gestione → Avvisi → Nuovo avviso. Compare nella Home, con il pallino rosso per chi non l'ha ancora letto: verde se è per tutti, arancio se è per il Direttivo. Per gli avvisi al Direttivo in Gestione → Avvisi vedi chi l'ha letto e quando. Tutti gli avvisi, anche scaduti, restano in Home → Avvisi → «Vedi tutti». Dopo la pubblicazione puoi mandarlo anche sul gruppo WhatsApp con un tocco.", "Manage → Announcements → New announcement. It shows on Home with a red dot for whoever hasn't read it yet: green when it is for everyone, orange when it is for the Board. For Board announcements, Manage → Announcements shows who read it and when. All announcements, expired ones included, stay in Home → Announcements → \"See all\". After publishing you can also send it to the WhatsApp group with one tap."]],
      [["Come faccio il check-in al ritrovo?", "How do I check people in?"],
        ["Gestione → Check-in al ritrovo, oppure «Check-in con QR» e inquadri la tessera digitale del socio.", "Manage → Check-in at the meeting point, or \"QR check-in\" and scan the member's digital card."]],
      [["Dove approvo iscrizioni e annullamenti in ritardo?", "Where do I approve late sign-ups and cancellations?"],
        ["Gestione → Richieste da approvare. Chi ha chiesto riceve una notifica con la tua decisione.", "Manage → Requests to approve. The member gets a notification with your decision."]],
      [["Come preparo la formazione?", "How do I set up the formation?"],
        ["Gestione → Formazione: assegni road captain, safety e scopa, poi pubblichi. I soci la vedono nel Run.", "Manage → Formation: assign road captains, safety and sweep, then publish. Members see it in the Run."]],
      [["Come faccio partire il Run?", "How do I start the Run?"],
        ["L'incaricato della partenza, il presidente, il direttore o il vice toccano «Fai partire» nel Run. Tutti i soci ricevono la notifica.", "The person in charge of the start, the president, the director or the deputy tap \"Start\" in the Run. All members get a notification."]],
      [["Un socio si è perso: cosa devo fare?", "A member got lost: what should I do?"],
        ["Capogruppo e safety ricevono l'avviso con la sosta proposta: chiamate il socio e confermate la sosta. Con «Segui su WhatsApp» aprite la chat dove arriva il suo viaggio di Google Maps. Direttore e vice sono informati e intervengono solo se serve.", "Road captain and safety get the alert with a suggested stop: call the member and confirm the stop. \"Follow on WhatsApp\" opens the chat where their Google Maps trip arrives. Director and deputy are informed and step in only if needed."]],
      [["Dove vedo le emergenze aperte?", "Where do I see open emergencies?"],
        ["Gestione → Emergenze: elenco delle richieste con posizione, tipo e stato. Ti arriva anche una notifica.", "Manage → Emergencies: the list of requests with position, type and status. You also get a notification."]],
      [["Posso caricare i Run da Excel?", "Can I import Runs from Excel?"],
        ["Sì: Gestione → Importa Run da Excel. Le istruzioni sul formato del file sono nella stessa schermata.", "Yes: Manage → Import Runs from Excel. The file format instructions are on the same screen."]]
    ],
    adm: [
      [["Come aggiungo un socio e gli mando l'invito?", "How do I add a member and send the invite?"],
        ["Gestione → Nuovo socio. Nella sua scheda tocca «Invia invito su WhatsApp»: il messaggio contiene il link che lo fa entrare e il codice.", "Manage → New member. In their profile tap \"Send invitation on WhatsApp\": the message has the sign-in link and the code."]],
      [["Un socio ha perso il telefono o il codice", "A member lost their phone or code"],
        ["Nella scheda del socio tocca «Nuovo codice»: quello vecchio smette di funzionare. Poi rimandagli l'invito.", "In the member's profile tap \"New code\": the old one stops working. Then resend the invite."]],
      [["Come invito tutti i soci in una volta?", "How do I invite all members at once?"],
        ["Gestione → Esporta codici di accesso (Excel): per ogni socio c'è il link d'invito e il collegamento WhatsApp già pronto.", "Manage → Export access codes (Excel): each member has the invite link and a ready WhatsApp link."]],
      [["Come carico l'elenco soci?", "How do I load the member list?"],
        ["Gestione → Importa soci da Excel. Puoi anche esportare l'elenco aggiornato.", "Manage → Import members from Excel. You can also export the updated list."]],
      [["Chi può fare cosa?", "Who can do what?"],
        ["Gestione → Profili di accesso: per ogni ruolo scegli i permessi, per esempio creare Run, vedere i telefoni o gestire le emergenze.", "Manage → Access profiles: choose the permissions for each role, such as creating Runs, seeing phone numbers or handling emergencies."]],
      [["Come passa un Prospect a Effettivo?", "How does a Prospect become a full member?"],
        ["Chi si iscrive entra come Prospect. Nella sua scheda tocca «Passa a Effettivo» e indica la data del passaggio. Le cariche del Direttivo, Head Road Captain e Safety si danno solo agli Effettivi.", "New members join as Prospect. In their profile tap \"Make full member\" and enter the date. Board roles, Head Road Captain and Safety are for full members only."]],
      [["Posso cambiare i permessi di un profilo predefinito?", "Can I change a built-in profile's permissions?"],
        ["Sì: Gestione → Profili di accesso. Ogni profilo predefinito parte da un preset che puoi personalizzare; «Ripristina preset» lo riporta com'era. Amministratore non si modifica. Per un profilo nuovo scegli «Parti da».", "Yes: Manage → Access profiles. Each built-in profile starts from a preset you can customise; \"Restore preset\" puts it back. Administrator can't be edited. For a new profile pick \"Start from\"."]],
      [["Dove cambio nome, logo e modalità di pagamento?", "Where do I change name, logo and payment details?"],
        ["Gestione → Impostazioni chapter per nome e logo, Gestione → Come pagare la quota per IBAN e contanti.", "Manage → Chapter settings for name and logo, Manage → How to pay the fee for IBAN and cash."]],
      [["Come segno chi ha pagato la quota associativa?", "How do I record who has paid the membership fee?"],
        ["Gestione → Quote associative. Scegli l'anno, tocca «Imposta quota» per dare l'importo a tutti i soci attivi, poi tocca un socio e accendi «Pagata». Il socio lo vede subito nella sua scheda Quote.", "Manage → Membership fees. Pick the year, tap \"Set fee\" to give the amount to every active member, then tap a member and turn on \"Paid\". The member sees it straight away in their Fees tab."]]
    ]
  };

  function li() { var i = RB.pref.lang === 'en' ? 1 : 0; return i; }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function groups() {
    var g = [['soci', t('help_g_soci')]];
    if (RB.can('runs_edit') || RB.can('signups_manage') || RB.can('formation_edit') || RB.can('emergency_manage')) g.push(['dir', t('help_g_dir')]);
    if (RB.can('members_edit') || RB.can('profiles_manage') || RB.can('settings_edit')) g.push(['adm', t('help_g_adm')]);
    return g;
  }
  RB.helpFaq = FAQ;
  RB.helpGroups = groups;

  /* q0: domanda scelta dalla ricerca globale, mostrata già aperta */
  RB.helpSheet = function (q0) {
    var gs = groups(), cur = gs[0][0], q = q0 ? norm(q0) : '', list = h('div', { id: 'help-list' });
    var search = h('input', { type: 'search', id: 'help-q', placeholder: t('help_search'), 'aria-label': t('help_search'), autocomplete: 'off', '.value': q0 || '',
      oninput: function () { q = norm(search.value.trim()); draw(); } });
    function item(x) {
      var L = li();
      return h('details', { class: 'faq' }, h('summary', null, x[0][L], RB.icon('down')), h('p', null, x[1][L]));
    }
    function draw() {
      RB.clear(list);
      var any = 0;
      gs.forEach(function (g) {
        if (!q && g[0] !== cur) return;
        var items = FAQ[g[0]].filter(function (x) { return !q || norm(x[0][li()] + ' ' + x[1][li()]).indexOf(q) >= 0; });
        if (!items.length) return;
        any += items.length;
        if (q && gs.length > 1) list.appendChild(RB.secT(g[1]));
        list.appendChild(h('div', { class: 'faq-box' }, items.map(item)));
      });
      if (!any) list.appendChild(RB.empty('quote', t('help_none'), t('help_none_d')));
    }
    var body = h('div', { id: 'help' },
      h('div', { class: 'list' },
        RB.row({ lead: RB.icon('quote'), title: t('tour_title'), sub: t('tour_sub'), id: 'help-tour', onclick: function () { RB.tour(); } }),
        RB.isStandalone() ? null : RB.row({ lead: RB.icon('plus'), title: t('ig_how_login'), id: 'help-install', onclick: function () { RB.installGuide(); } })),
      h('div', { class: 'help-search' }, search),
      gs.length > 1 ? h('div', { class: 'help-tabs', id: 'help-tabs' }, RB.seg(gs.map(function (g) { return { v: g[0], label: g[1] }; }), cur, function (v) { cur = v; draw(); })) : null,
      list);
    draw();
    if (q0) { var d1 = list.querySelector('details'); if (d1) d1.open = true; }
    return RB.sheet({ title: t('help_title'), content: body, full: true, leftLabel: t('close') });
  };
})();
