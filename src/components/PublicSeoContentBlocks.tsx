import type { Lang } from '../i18n';

interface SeoBlockProps {
  lang: Lang;
  onNavigate?: (view: 'features' | 'pricing' | 'verify' | 'guides' | 'about' | 'contact' | 'faq') => void;
}

export function FeaturesSeoGuide({ lang, onNavigate }: SeoBlockProps) {
  const fr = lang === 'fr';
  return (
    <article className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-10">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-10 space-y-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400">
          {fr ? 'Guide clair des fonctionnalités' : 'Plain-Language Guide to Features'}
        </p>
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white leading-tight">
          {fr
            ? 'Comment cette plateforme aide vraiment une école au quotidien'
            : 'How This Platform Actually Helps a School Every Day'}
        </h2>
        <p className="text-base text-slate-700 dark:text-slate-300 leading-relaxed">
          {fr
            ? 'Gérer une école ne devrait pas demander des dizaines de classeurs, des feuilles Excel perdues ou de longues files devant le bureau de l’intendant. Nous avons regroupé les tâches essentielles — inscriptions, présence, notes, bulletins scolaires, paiements Mobile Money et classes en ligne — dans un seul espace simple que même les personnes peu habituées à l’informatique peuvent utiliser sereinement.'
            : 'Running a school should not require stacks of paper ledgers, misplaced spreadsheets, or long queues outside the bursar’s office. We bring everyday school work — admissions, attendance, teacher marks, report cards, Mobile Money fee tracking, and live online classes — into one calm, clearly labelled workspace that staff and parents of any age can read and use comfortably.'}
        </p>

        <div className="grid sm:grid-cols-2 gap-6 pt-2">
          <div className="space-y-2">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {fr ? '1. De la maternelle au secondaire, tout est lié' : '1. Nursery, Primary, and Secondary Connected'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {fr
                ? 'Chaque niveau garde ses propres règles d’évaluation : observations et compétences en maternelle, séquences en primaire, coefficients et filières techniques au secondaire. Lorsqu’un enseignant crée une classe en ligne ou saisit des notes, il sélectionne simplement le niveau et la classe concernée, et les matières liées apparaissent automatiquement.'
                : 'Every education level keeps its own grading rules: developmental observations in Nursery, continuous class scores in Primary, and weighted coefficients or technical trade practicals in Secondary. When a teacher starts an online class or enters marks, picking a level immediately shows the linked classes and matching subjects.'}
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {fr ? '2. Saisie des notes puis validation hiérarchique' : '2. Calm Mark Entry and Official Sign-Off'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {fr
                ? 'Les enseignants remplissent toutes les notes de leurs matières, enregistrent leur brouillon autant de fois que nécessaire, puis soumettent officiellement au Censeur ou au Secrétariat. L’administration vérifie les moyennes, valide et imprime des bulletins A4 propres en anglais, en français ou en version bilingue.'
                : 'Teachers enter all student marks for their assigned subjects, save drafts as often as needed, and submit cleanly to the Vice Principal or Secretary once finished. School leaders check averages, approve the sheet, and generate crisp A4 report cards in English, French, or both languages.'}
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {fr ? '3. Paiements Mobile Money vérifiés par un humain' : '3. Human-Verified Tuition Payments'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {fr
                ? 'Les parents paient directement sur le numéro MTN Mobile Money ou Orange Money officiel de l’école, indiquent la référence SMS et joignent la capture. Rien n’est marqué « payé » tant que l’intendant n’a pas vérifié l’argent réellement reçu. Un reçu PDF officiel avec code QR est ensuite généré.'
                : 'Parents pay directly to the school’s official MTN Mobile Money or Orange Money account, type the transaction reference from their phone, and attach a screenshot. Nothing is marked paid until the school bursar confirms the funds arrived, preventing mistakes and disputes. Only then is an official QR-checked PDF receipt issued.'}
            </p>
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {fr ? '4. Classe virtuelle et tableau blanc spacieux' : '4. Built-In Live Class & Extra-Large Whiteboard'}
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {fr
                ? 'Pas besoin d’envoyer vos élèves sur des liens externes compliqués. Les enseignants démarrent un cours en un clic, écrivent sur un grand tableau blanc multipages avec règles et graphiques, partagent des documents PDF, posent des questions en direct et peuvent enregistrer la leçon sur leur appareil pour les absents.'
                : 'There is no need to send families to confusing external apps. Teachers start a class directly in the browser, teach on a spacious multi-page whiteboard with math tools and PDF imports, answer student questions in real time, and record a copy to their own device to share with absent learners.'}
            </p>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-3">
          {onNavigate && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('pricing')}
                className="px-5 py-2.5 rounded-lg bg-[#0F2942] text-white dark:bg-amber-600 text-sm font-semibold"
              >
                {fr ? 'Voir les tarifs simples' : 'See Simple Pricing'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('guides')}
                className="px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold"
              >
                {fr ? 'Lire nos guides pratiques' : 'Read Practical Guides'}
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}

export function PricingSeoGuide({ lang, onNavigate }: SeoBlockProps) {
  const fr = lang === 'fr';
  return (
    <article className="max-w-5xl mx-auto px-4 sm:px-6 pb-16 space-y-8">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-10 space-y-5">
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          {fr ? 'Comprendre nos tarifs sans jargon technique' : 'Understanding Our Pricing Without Fine Print'}
        </h2>
        <p className="text-base text-slate-700 dark:text-slate-300 leading-relaxed">
          {fr
            ? 'Chaque école est différente : une petite maternelle de quartier n’a pas les mêmes besoins qu’un grand lycée bilingue et technique. Nos forfaits évoluent selon le nombre d’élèves, l’espace de stockage des documents et les modules activés. Il n’y a aucun prélèvement bancaire surprise.'
            : 'Every school is different. A neighborhood nursery school does not need the same capacity as a large bilingual secondary and technical campus. Our plans scale naturally with student enrollment, document storage, and active modules — with transparent pricing and no surprise automatic card charges.'}
        </p>

        <div className="grid md:grid-cols-3 gap-5 pt-2 text-sm">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-5 space-y-2">
            <h3 className="font-bold text-slate-900 dark:text-white">
              {fr ? 'Comment choisir le bon forfait ?' : 'How to Pick the Right Plan'}
            </h3>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {fr
                ? 'Commencez par compter le nombre approximatif d’élèves actifs cette année scolaire. Si vous prévoyez d’importer beaucoup de bulletins scannés ou d’enregistrements de cours, choisissez une formule offrant plus de stockage.'
                : 'Start by estimating how many active students are enrolled this academic year. If your school uploads lots of scanned report cards or lesson recordings, choose a plan with higher document storage.'}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-5 space-y-2">
            <h3 className="font-bold text-slate-900 dark:text-white">
              {fr ? 'Vos données restent toujours protégées' : 'Your School Data Is Never Deleted'}
            </h3>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {fr
                ? 'Si un abonnement arrive à échéance, nous accordons une période de grâce puis le portail passe en lecture seule. Vos anciens reçus, listes d’élèves et bulletins restent consultables jusqu’au renouvellement.'
                : 'If a subscription expires, we give your school a grace period and then switch the workspace to safe read-only access. Your past receipts, class rosters, and report cards stay intact and viewable until you renew.'}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-5 space-y-2">
            <h3 className="font-bold text-slate-900 dark:text-white">
              {fr ? 'Paiement simple par Mobile Money' : 'Straightforward Renewal Process'}
            </h3>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {fr
                ? 'Réglez par MTN Mobile Money ou Orange Money, envoyez votre référence de transaction et recevez un reçu clair dès validation par notre équipe.'
                : 'Pay through the listed official MTN Mobile Money or Orange Money channels, submit your reference ID, and receive confirmation as soon as our billing team verifies the transfer.'}
            </p>
          </div>
        </div>

        <div className="pt-3 flex flex-wrap items-center gap-3">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {fr ? 'Vous avez un doute sur le forfait adapté à votre établissement ?' : 'Not sure which plan fits your school size?'}
          </p>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('contact')}
              className="text-sm font-semibold text-[#0F2942] dark:text-amber-400 underline underline-offset-4"
            >
              {fr ? 'Parler à notre équipe →' : 'Talk to our team →'}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}

export function VerifyReportSeoGuide({ lang, onNavigate }: SeoBlockProps) {
  const fr = lang === 'fr';
  return (
    <article className="max-w-4xl mx-auto px-4 sm:px-6 pb-14 space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-9 space-y-5">
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          {fr ? 'Comment vérifier un bulletin scolaire ou un reçu de paiement ?' : 'How to Check a Report Card or Payment Receipt'}
        </h2>
        <p className="text-base text-slate-700 dark:text-slate-300 leading-relaxed">
          {fr
            ? 'Cet outil gratuit aide les parents, les chefs d’établissement et les services d’admission à s’assurer qu’un reçu de scolarité ou un bulletin papier n’a pas été modifié. Il suffit de saisir le code imprimé sur le document (ou de scanner son code QR).'
            : 'This free public checker helps parents, school principals, and admissions officers confirm that a printed tuition receipt or student report card is genuine and unchanged. Simply type the code printed on the paper document or scan its QR code with your phone camera.'}
        </p>

        <ol className="space-y-3 text-sm text-slate-700 dark:text-slate-300 list-decimal list-inside leading-relaxed">
          <li>
            <strong>{fr ? 'Trouvez le code de vérification :' : 'Find the verification code:'}</strong>{' '}
            {fr
              ? 'Il est généralement imprimé en bas du reçu ou du bulletin, juste à côté du code QR.'
              : 'It is printed near the bottom of the official receipt or report card right beside the QR code.'}
          </li>
          <li>
            <strong>{fr ? 'Saisissez-le exactement :' : 'Type it carefully:'}</strong>{' '}
            {fr
              ? 'Recopiez les lettres et les chiffres tels qu’ils apparaissent sur le document, puis appuyez sur « Vérifier ».'
              : 'Enter the letters and numbers exactly as shown on the document, then press the Verify button.'}
          </li>
          <li>
            <strong>{fr ? 'Comparez les informations affichées :' : 'Compare what appears on screen:'}</strong>{' '}
            {fr
              ? 'Le nom de l’école, le nom de l’élève et le montant ou la moyenne affichés ici doivent correspondre mot pour mot au document papier.'
              : 'The school name, student name, and confirmed fee amount or term average shown on screen should match your printed copy word for word.'}
          </li>
        </ol>

        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-4 text-sm text-amber-950 dark:text-amber-100 leading-relaxed">
          <strong>{fr ? 'Protection de la vie privée :' : 'Privacy Note:'}</strong>{' '}
          {fr
            ? 'Pour protéger les élèves, cette page n’affiche jamais de numéro de téléphone personnel, d’adresse domiciliaire ni de note confidentielle détaillée. Seules les informations minimales prouvant l’authenticité du document sont montrées.'
            : 'To protect student privacy, this public page never displays private phone numbers, home addresses, or detailed discipline notes. It shows only the minimum confirmation details needed to prove the document is authentic.'}
        </div>

        <div className="text-sm text-slate-600 dark:text-slate-300">
          {fr ? 'Si un code ne fonctionne pas ou si un montant ne correspond pas, ' : 'If a code cannot be found or a printed amount looks different, '}
          {onNavigate ? (
            <button
              type="button"
              onClick={() => onNavigate('contact')}
              className="font-semibold text-[#0F2942] dark:text-amber-400 underline underline-offset-4"
            >
              {fr ? 'contactez directement l’école ou notre support.' : 'contact the school or our support team right away.'}
            </button>
          ) : (
            <span>{fr ? 'contactez directement l’école.' : 'please contact the school directly.'}</span>
          )}
        </div>
      </div>
    </article>
  );
}

export function GuidesSeoIntro({ lang }: { lang: Lang }) {
  const fr = lang === 'fr';
  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-2">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-3">
        <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
          {fr ? 'Des explications simples écrites pour la vraie vie scolaire' : 'Helpful Articles Written for Real School Life'}
        </h2>
        <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
          {fr
            ? 'Chaque article ci-dessous répond à une question concrète que se posent les parents, enseignants, intendants et directeurs : comment éviter les erreurs de reçus de scolarité, comment préparer les bulletins bilingues sans stress, comment réviser efficacement avec d’anciennes épreuves ou organiser des séances d’étude en ligne calmes. Tout est écrit étape par étape, sans jargon.'
            : 'Every article below answers a practical question parents, teachers, bursars, students, and principals deal with every term: checking tuition receipts safely, preparing bilingual report cards without last-minute panic, revising with real past exam papers, and running calm online study sessions. Everything is written step by step in everyday language.'}
        </p>
        <p className="text-xs text-slate-500 dark:text-slate-400 pt-1">
          {fr
            ? 'Note éditoriale : nos guides sont relus et mis à jour selon les réalités concrètes des écoles anglophones, francophones et techniques. Aucun faux témoignage ni statistique inventée n’y figure.'
            : 'Editorial note: our guides are reviewed and updated around the real day-to-day workflows of Anglophone, Francophone, and technical schools. We do not publish invented statistics or paid testimonials.'}
        </p>
      </div>
    </section>
  );
}

export function AboutSeoGuide({ lang }: { lang: Lang }) {
  const fr = lang === 'fr';
  return (
    <div className="pt-6 mt-6 border-t border-slate-200 dark:border-slate-800 space-y-5">
      <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
        {fr ? 'Pourquoi nous gardons ce site simple et accessible' : 'Why We Keep Things Simple and Readable'}
      </h2>
      <p className="text-sm sm:text-base text-slate-700 dark:text-slate-300 leading-relaxed">
        {fr
          ? 'Dans beaucoup d’écoles, les personnes qui suivent les élèves ne sont pas des informaticiens : ce sont des directeurs expérimentés, des grands-parents qui paient les frais de scolarité ou des enseignants très occupés. Nous écrivons chaque bouton avec des mots simples et gardons la navigation courte pour que tout le monde trouve immédiatement ce qu’il cherche.'
          : 'In many schools, the people checking receipts and guiding students are not software engineers — they are experienced principals, busy teachers, and parents or grandparents aged 60 and above. We label buttons in plain everyday words, keep page layouts calm, and make text easy to read on both phones and computers.'}
      </p>
      <div className="grid sm:grid-cols-2 gap-4 text-sm">
        <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
          <h3 className="font-bold text-slate-900 dark:text-white">
            {fr ? 'Zéro faux chiffre, zéro fausse promesse' : 'Honest Information Only'}
          </h3>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            {fr
              ? 'Nous ne publions pas de faux témoignages ni de statistiques inventées. Chaque statut affiché sur le site — qu’il s’agisse d’un reçu payé ou d’une classe en direct — reflète exactement ce qui est enregistré dans la base de données.'
              : 'We do not publish fake testimonials or made-up statistics. Every status shown across the platform — from a verified receipt to whether a class is live or ended — reflects the real record stored in the database.'}
          </p>
        </div>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
          <h3 className="font-bold text-slate-900 dark:text-white">
            {fr ? 'Confidentialité des familles d’abord' : 'Family Privacy Comes First'}
          </h3>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            {fr
              ? 'Chaque établissement possède son propre espace privé et isolé. Aucune donnée d’élève ni de parent n’est vendue à des courtiers tiers, et aucune publicité n’apparaît dans les espaces privés de travail.'
              : 'Every school works inside its own private, isolated workspace. Student and parent records are never sold to third-party brokers, and no advertisements are placed inside authenticated student, parent, teacher, or school portals.'}
          </p>
        </div>
      </div>
      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        {fr
          ? 'Comment ce site reste utile pour les visiteurs publics : nos guides gratuits (notation GCE/BEPC/BAC, révision sur annales, vérification Mobile Money, protection des archives) sont ouverts à tous sans création de compte. Les outils internes d’école commencent toujours par une base vierge afin que chaque établissement saisisse ses vraies classes, enseignants et élèves.'
          : 'Our public resource library stays free for everyone without creating an account — covering GCE and BEPC/BAC grading, past-paper revision habits, Mobile Money safety, and student data protection. Every school workspace also starts completely clean so each institution registers only its own real classes, teachers, and students.'}
      </p>
    </div>
  );
}

export function ContactSeoGuide({ lang, onNavigate }: SeoBlockProps) {
  const fr = lang === 'fr';
  return (
    <article className="max-w-5xl mx-auto px-4 sm:px-6 pb-16 space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 sm:p-10 space-y-5">
        <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          {fr ? 'Comment obtenir une réponse rapide de notre équipe' : 'How to Get a Quick, Helpful Answer'}
        </h2>
        <p className="text-base text-slate-700 dark:text-slate-300 leading-relaxed">
          {fr
            ? 'Que vous soyez un parent qui vérifie un reçu, un enseignant qui prépare sa classe virtuelle ou un directeur souhaitant inscrire son école, décrivez simplement votre besoin en quelques lignes. Nous répondons en anglais et en français.'
            : 'Whether you are a parent checking a receipt, a teacher setting up a virtual class, or a principal registering a school, just tell us what you need in a few plain sentences. Our team responds in both English and French.'}
        </p>
        <div className="grid sm:grid-cols-3 gap-4 text-sm">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
            <h3 className="font-bold text-slate-900 dark:text-white">{fr ? 'Parents & élèves' : 'Parents & Students'}</h3>
            <p className="text-slate-600 dark:text-slate-300">
              {fr
                ? 'Indiquez le nom de l’école, le nom complet de l’élève et votre code de reçu ou de bulletin si vous en avez un.'
                : 'Include the school name, the student’s full name, and your receipt or report card code if you have it handy.'}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
            <h3 className="font-bold text-slate-900 dark:text-white">{fr ? 'Écoles & directions' : 'School Administrators'}</h3>
            <p className="text-slate-600 dark:text-slate-300">
              {fr
                ? 'Précisez votre ville, les niveaux enseignés (maternelle, primaire, secondaire) et le nombre approximatif d’élèves.'
                : 'Share your city, the levels you teach (Nursery, Primary, Secondary), and roughly how many students you have.'}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-1">
            <h3 className="font-bold text-slate-900 dark:text-white">{fr ? 'Aide technique' : 'Technical Help'}</h3>
            <p className="text-slate-600 dark:text-slate-300">
              {fr
                ? 'Décrivez la page sur laquelle vous étiez et le message affiché à l’écran. Une réponse claire suivra par e-mail.'
                : 'Tell us which page you were using and what message appeared on screen so we can point you to the exact fix.'}
            </p>
          </div>
        </div>
        {onNavigate && (
          <div className="pt-2 flex flex-wrap gap-3 text-sm">
            <button type="button" onClick={() => onNavigate('verify')} className="font-semibold text-[#0F2942] dark:text-amber-400 underline underline-offset-4">
              {fr ? 'Vérifier un reçu ou bulletin →' : 'Verify a Receipt or Report Card →'}
            </button>
            <button type="button" onClick={() => onNavigate('faq')} className="font-semibold text-[#0F2942] dark:text-amber-400 underline underline-offset-4">
              {fr ? 'Consulter la FAQ →' : 'Browse Frequently Asked Questions →'}
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
