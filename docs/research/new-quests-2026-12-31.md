# Новые квесты «Шерсть вокруг!» и «На улице»: фактическая база и черновики текстов

Дата сверки: 2026-12-31. Рабочий документ-исследование для владельца и команды «Спаси друга». Не является ветеринарной консультацией, диагнозом или лечением. Код, `data/quest.json`, дизайн, тесты и Notion не изменялись.

Все цитаты ниже взяты со страниц, открытых 2026-12-31. Переводы и смысловые пометки — редакционные. Сроки наблюдения, лимиты повторов и критерии освоения не выдумываются: для правил движка везде оставлено `null`.

---

## 1. Выбор фокуса

### «Шерсть вокруг!» — уход за шерстью и вычёсывание

Фокус: спокойный осмотр шерсти и кожи → подбор инструмента под тип шерсти → первая короткая сессия расчёсывания с наблюдением за реакцией кошки → регулярный бережный уход и распознавание тревожных признаков.

Почему так: источники согласны, что регулярное расчёсывание полезно (убирает отмершую шерсть, снижает риск колтунов и проглоченной шерсти), но расходятся в точной частоте и подчёркивают индивидуальный подход, короткие сессии и прекращение при дискомфорте. Поэтому частота в квесте — **учебный ориентир**, а не экспертный порог.

### «На улице» — безопасный контролируемый выход на улицу

**Выбранный фокус:** постепенное приучение к **кошачьей шлейке и лёгкому поводку** с выходом на улицу только под присмотром, на шлейке, в тихом знакомом месте и с правом кошки отказаться. **Переноска** при этом — не замена прогулке, а безопасное укрытие/транспорт и «точка возврата» (её тоже полезно приучать заранее). Свободный выгул на улице квестом не предлагается.

Почему фокус такой:

- AAFP/ISFM 2013 и AAFP 2024 называют контролируемый доступ на улицу (вольер/катио, безопасный забор или прогулка на шлейке и поводке) способом дать кошке стимуляцию, снижая риски улицы.
- AAFP/ISFM 2013 прямо оговаривает: прогулка на шлейке безопасна, **только если** кошка положительно обучена шлейке и халтеру, а поводок провисает и позволяет кошке выбирать, куда идти.
- SPCA NZ поддерживает прогулки в шлейке при подходящей экипировке, благополучии кошки и остановке при стрессе; SF SPCA и Ontario SPCA дают пошаговое обучение дома.
- При этом PDSA и Cats Protection (обе — 2024) не рекомендуют прогулки на поводке большинству кошек: ограничение свободы, потеря контроля, территория, страх, собаки и риск побега. Этот голос обязательно отражён в текстах квеста и в разделе «Спорно»: прогулка — не обязанность и не «достижение», а вариант для подходящей кошки; если кошке не нравится — это нормальный результат.

**Почему переноска — вспомогательная, а не главная тема:** приучение к переноске хорошо поддержано источниками (AAFP/ISFM 2011 и 2013, RSPCA UK), но это прежде всего безопасное место дома и транспорт (ветеринар, переезд), а не «выход на улицу». В квесте «На улице» переноска упоминается как безопасное убежище/способ вынести кошку на улицу и вернуть домой, а также как альтернатива, если прогулки кошке не подходят.

---

## 2. Источники: уход за шерстью

### Таблица источников

| ID | Организация | Название | Дата / год | URL | Проверено |
| --- | --- | --- | --- | --- | --- |
| G1 | ASPCA | Cat Grooming Tips | Дата на странице не указана (копирайт 2026) | https://www.aspca.org/pet-care/cat-care/cat-grooming-tips | 2026-12-31 |
| G2 | RSPCA (Великобритания) | Grooming your cat | Дата на странице не указана (копирайт 2026) | https://www.rspca.org.uk/adviceandwelfare/pets/cats/health/grooming | 2026-12-31 |
| G3 | PDSA | Your cat's health (раздел Grooming your cat) | Дата на странице не указана | https://www.pdsa.org.uk/pet-help-and-advice/looking-after-your-pet/kittens-cats/cat-health | 2026-12-31 |
| G4 | Cornell Feline Health Center (Cornell University College of Veterinary Medicine) | A Hairy Dilemma | Дата на странице не указана | https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/hairy-dilemma | 2026-12-31 |
| G5 | Cornell Feline Health Center (Cornell University College of Veterinary Medicine) | Loving Care for Older Cats | Дата на странице не указана | https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/loving-care-older-cats | 2026-12-31 |

Дополнительно сверено (не входит в пятёрку основных): ASPCA, General Cat Care — https://www.aspca.org/pet-care/cat-care/general-cat-care — «Frequent brushing helps keep your cat's coat clean, reduces the amount of shedding and cuts down on the incidence of hairballs».

### G1. ASPCA — Cat Grooming Tips

URL: https://www.aspca.org/pet-care/cat-care/cat-grooming-tips

Ключевые тезисы и точные цитаты:

- «Brushing your cat not only removes dirt, grease and dead hair from her coat, but it helps to remove skin flakes and stimulates blood circulation, improving the overall condition of her skin.» — Расчёсывание убирает грязь, жир и отмершую шерсть, а также перхоть и улучшает кровообращение и состояние кожи.
- «One or two brushings per week will help kitty to keep her healthy glow» — Ориентир ASPCA для общего ухода: 1–2 расчёсывания в неделю.
- «For short-haired cats: With a metal comb, work the brush through your cat’s fur from head to tail to remove dirt and debris. Work along the lie of her fur, brushing in the direction the coat grows.» — Короткошёрстных расчёсывают по направлению роста шерсти, участок за участком, включая грудь и живот.
- «For long-haired cats: Long-haired cats who live indoors shed throughout the year and need grooming sessions every few days to remove dead hair and prevent tangles.» — Длинношёрстным, живущим дома, нужны сессии каждые несколько дней.
- «During your weekly grooming sessions, run your hands along your cat’s body, checking for wounds, bumps and hidden tangles.» — Во время ухода проводите руками по телу и проверяйте, нет ли ранок, шишек и скрытых колтунов.
- «Neglecting to brush your kitty’s coat can lead to painful tangles and a bellyful of hair.» — Запущенная шерсть ведёт к болезненным колтунам и скоплению шерсти в желудке.
- «If, despite regular brushing, your cat continues to suffer from hairballs, there are several remedies available. Please ask your vet to recommend a solution.» — Если, несмотря на регулярное расчёсывание, проблемы с шерстью/комками шерсти сохраняются, решение стоит обсудить с ветеринаром (в квесте не даём медицинских назначений).
- «if you see bald patches in your cat’s fur or notice a significant loss of hair, the underlying cause may be a health-related problem and should be investigated by a veterinarian.» — Залысины или заметная потеря шерсти — повод показать кошку ветеринару.
- «If your cat fights the grooming process, and there is some potential that injury could occur to your cat or yourself, please make an appointment with a professional groomer or a veterinarian to have your cat groomed.» — Если кошка активно сопротивляется и есть риск травмы, лучше обратиться к грумеру или ветеринару.
- «Matted hair can be painful and lead to underlying skin problems.» — Колтуны могут быть болезненными и приводить к проблемам кожи.

### G2. RSPCA (UK) — Grooming your cat

URL: https://www.rspca.org.uk/adviceandwelfare/pets/cats/health/grooming

- «Regular grooming allows you to spend quality time with your cat, as well as providing the opportunity to monitor their health. Grooming also removes dust, dead skin and loose hairs, prevents serious tangling and matting and can improve circulation.» — Регулярный уход — это время вместе и возможность следить за здоровьем; он убирает пыль, отмершую кожу и шерсть, предотвращает колтуны и улучшает кровообращение.
- «short, regular sessions are best. Use praise and treats to help your cat associate grooming with nice things. Some cats find grooming uncomfortable, so if you notice your cat twitching, swishing their tail, growling or hissing, end the session.» — Короткие регулярные сессии лучше; хвалите и угощайте. Если кошка подёргивается, машет хвостом, рычит или шипит — закончите сессию.
- «Many long-haired cats need grooming every day to prevent knots from forming, while short-haired cats generally do a good job of grooming themselves. However, grooming sessions at least once a week are still important to help keep their coat in a good condition.» — Длинношёрстным часто нужен ежедневный уход, короткошёрстным — хотя бы раз в неделю.
- «Use a wide-toothed metal comb and follow the direction the hair grows in naturally. Include your cat's chest and abdomen, behind their ears, the backs of their legs and armpit area, where tangles tend to form.» — Гребень с широкими зубьями, по росту шерсти; особое внимание груди, животу, за ушами, задним лапам и подмышкам.
- «Specialised dematting combs, which should be used instead of attempting to cut matted fur with scissors, as there is the risk of cutting your cat's skin.» — Колтуны разбирают специальным гребнем, а не вырезают ножницами из-за риска порезать кожу.
- «Slicker brushes, which are good for pulling out dead hair and breaking down mats in long-haired cats.» — Сликер хорошо вычёсывает отмершую шерсть и разбирает колтуны у длинношёрстных.
- «grooming mitts, which are useful for removing the dead hair from shorter-coated breeds.» — Рукавицы для ухода удобны для короткошёрстных.
- «Look for issues such as sore patches, wounds or matted fur, and if the condition of your cat's coat changes, visit your vet for a check-up.» — Ищите болезненные участки, ранки и колтуны; если состояние шерсти изменилось — к ветеринару.

### G3. PDSA — Your cat's health (Grooming your cat)

URL: https://www.pdsa.org.uk/pet-help-and-advice/looking-after-your-pet/kittens-cats/cat-health

- «Groom them regularly. Longhaired cats will need much more grooming than shorthairs. Cats usually love the extra attention and it’s a great way for the two of you to bond.» — Регулярный уход нужен всем, длинношёрстным — намного больше; это способ провести время вместе.
- «Cats are very clean and will spend up to half their day grooming themselves.» — Кошки сами чистоплотны и могут проводить за грумингом до половины дня.
- «Start off with really short grooming sessions to get your kitten used to being brushed. Gradually build up the time you spend grooming them until they’re relaxed and happy to be touched on all areas of their body, like their paws, ears, and stomach.» — Начинайте с очень коротких сессий и постепенно увеличивайте время.
- «Comb and brush a long-haired cat once a day.» — Длинношёрстную кошку расчёсывать примерно раз в день.
- «Brush a short-haired cat twice a week.» — Короткошёрстную — примерно два раза в неделю.
- «Buy a brush and comb that are suited to your cat’s hair type.» — Инструмент подбирают под тип шерсти.
- «If you notice any changes in their fur or if them seem itchy and uncomfortable, they might have skin allergies.» — Изменения шерсти, зуд и дискомфорт — повод обсудить с ветеринаром.
- В списке признаков, с которыми стоит идти к ветеринару: «skin conditions», «signs of pain, such as not wanting to be touched», «A big change in your cat’s behaviour could also be a sign that they’re under the weather.»

### G4. Cornell Feline Health Center — A Hairy Dilemma

URL: https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/hairy-dilemma

- «As your cat grooms herself, she swallows a lot of the dead hair that has come loose.» — При груминге кошка проглатывает много отмершей шерсти.
- «Long-haired breeds - such as Persians and Maine Coons - are at significantly greater risk than short-haired breeds. And the development of hairballs is more frequent in seasons of the year when cats shed their coats.» — Длинношёрстные породы в группе большего риска; сезон линьки увеличивает частоту.
- «Get your cat accustomed to a daily brushing and combing.» — Приучайте кошку к ежедневному расчёсыванию (в контексте снижения риска скоплений шерсти).
- «if your cat is lethargic and refuses to eat for more than a day or so, or has had repeated episodes of unproductive retching, you should consult your veterinarian without delay.» — Вялость и отказ от еды более суток или повторная безрезультатная рвота — срочно к ветеринару.
- «It may instead be a sign that the animal is suffering from a serious respiratory ailment, such as asthma» — Частые покашливания могут быть не «комком шерсти», а признаком серьёзного заболевания; это решает ветеринар.
- «keep the floors of your home free of thread, paper clips, twist-wraps, and other materials that, if ingested, can become dangerous hairball ingredients.» — Убирайте нитки, скрепки, проволоку и мелочи с пола, чтобы кошка не проглотила их.

### G5. Cornell Feline Health Center — Loving Care for Older Cats

URL: https://www.vet.cornell.edu/departments-centers-and-institutes/cornell-feline-health-center/health-information/feline-health-topics/loving-care-older-cats

- «Older cats can benefit from more frequent hands-on help if their self-grooming begins to wane. (Be aware that a sudden lack of grooming may signal a health problem.) This is particularly crucial for longhaired cats who become uncomfortably matted.» — Пожилым кошкам может требоваться больше помощи в уходе; внезапное прекращение груминга может быть признаком проблемы со здоровьем.
- «Gently brushing or combing removes loose hairs and stimulates circulation and sebaceous gland secretions, returning luster to the coat.» — Мягкое расчёсывание убирает отмершую шерсть и возвращает блеск.

---

## 3. Источники: безопасный выход на улицу

### Таблица источников

| ID | Организация / авторы | Название | Дата / год | URL | Проверено |
| --- | --- | --- | --- | --- | --- |
| O1 | AAFP / ISFM (S. L. H. Ellis и соавт.) | AAFP and ISFM Feline Environmental Needs Guidelines, J Feline Med Surg 2013;15(3):219–230 | 2013 | https://pmc.ncbi.nlm.nih.gov/articles/PMC11383066/ (DOI 10.1177/1098612X13477537) | 2026-12-31 |
| O2 | AAFP | 2024 AAFP indoor/outdoor lifestyle position statement, J Feline Med Surg 2024;26(2) | 2024 | https://pmc.ncbi.nlm.nih.gov/articles/PMC10911301/ (DOI 10.1177/1098612X241227827) | 2026-12-31 |
| O3 | SPCA New Zealand | Cats in Harnesses and on Leashes (position statement) | Дата на странице не указана | https://www.spca.nz/advice-and-welfare/article/cats-in-harness-on-leashes (канонический: https://www.spca.nz/advocacy/position-statements/article/cats-in-harnesses-and-on-leashes) | 2026-12-31 |
| O4 | PDSA | Walking a cat on a lead – is it a good idea? | 24 октября 2024 | https://pdsa.org.uk/what-we-do/blog/walking-a-cat-on-a-lead-is-it-a-good-idea | 2026-12-31 |
| O5 | Cats Protection (UK) | Should I walk my cat on a harness and lead? | 11 января 2024 | https://cats.org.uk/cats-blog/should-i-walk-my-cat-on-a-harness-and-lead | 2026-12-31 |
| O6 | San Francisco SPCA | Leash Training (Cats) | Дата на странице не указана | https://sfspca.org/resource/leash-training | 2026-12-31 |
| O7 | Ontario SPCA and Humane Society | How to teach your cat to walk on a leash | 24 ноября 2023 | https://ontariospca.ca/blog/how-to-teach-your-cat-to-walk-on-a-leash | 2026-12-31 |
| O8 | AAFP / ISFM (I. Rodan и соавт.) | AAFP and ISFM Feline-Friendly Handling Guidelines, J Feline Med Surg 2011;13(5):364–375 | 2011 | https://pmc.ncbi.nlm.nih.gov/articles/PMC11107994/ (DOI 10.1016/j.jfms.2011.03.012) | 2026-12-31 |

Дополнительно сверены (использованы как подтверждение, не входят в восьмёрку основных):

- SPCA NZ, Keeping Cats Safe at Home — https://www.spca.nz/advocacy/position-statements/article/keeping-cats-safe-at-home — «SPCA advocates for companion cats to be kept at home to keep them safe from harm and promote positive welfare»; варианты — обогащённая домашняя среда, безопасный двор, катио.
- RSPCA UK, Creating a good home for your cat — https://www.rspca.org.uk/adviceandwelfare/pets/cats/environment — про переноску: «Leave the carrier out in your home at all times… so your cat doesn’t only associate the carrier with stressful experiences»; «Take small and gradual steps and ensure it’s a positive experience»; «Never use punishment techniques, such as shouting».

### O1. AAFP/ISFM — Feline Environmental Needs Guidelines (2013)

URL: https://pmc.ncbi.nlm.nih.gov/articles/PMC11383066/

- «Leash-walking is another safe option, as long as the cat has been positively trained to leash and halter, and leash-walking is loose, allowing the cat choice as to where it wants to walk.» — Прогулка на шлейке — безопасный вариант, если кошка положительно обучена шлейке и поводку, поводок провисает и кошка сама выбирает, куда идти.
- «An outdoor enclosure protects the cat from injury and from contact with predators and with free-roaming cats, which may increase the risk of infectious disease exposure.» — Уличный вольер защищает от травм, хищников и контакта с свободно гуляющими кошками.
- «A cat carrier is a transportable, safe place that smells familiar to the cat; avoid carriers that do not allow concealment (eg, open wire cages), or place a blanket over part of the carrier to aid hiding.» — Переноска — переносимое безопасное место со знакомым запахом; избегайте конструкций без возможности спрятаться, можно накрыть часть переноски тканью.
- «A cat carrier that is always left out in an area that is easily accessible to the cat is a portable safe place that minimizes stress associated with transportation or a change in environment.» — Если переноска всегда стоит на доступном месте, она становится переносимым безопасным местом и снижает стресс при перевозке/смене обстановки.
- «Do not force interaction with a cat. Let the cat initiate, choose and control the type of human contact» — Не заставляйте кошку взаимодействовать; пусть она сама начинает, выбирает и контролирует контакт.
- «Hiding is a coping behavior that cats display in response to stressful situations and when they want to avoid interactions with other cats, animals or people.» — Прятанье — способ справляться со стрессом.
- «Cats prefer a familiar territory in which they have an awareness of their physical and social environment. This sense of control makes the cat feel comfortable and reduces stress.» — Кошки предпочитают знакомую территорию и ощущение контроля; это снижает стресс.
- «Indoor resting areas, such as a perch or secluded surface, should include a location that allows the cat visibility of the outdoors.» — Дома полезно место, откуда кошка видит улицу.

### O2. AAFP — 2024 indoor/outdoor lifestyle position statement

URL: https://pmc.ncbi.nlm.nih.gov/articles/PMC10911301/

- «Safety is the primary concern when letting cats outdoors.» — Безопасность — главный приоритет при доступе на улицу.
- «Providing controlled access to the outdoors, such as an outdoor enclosure, use of a cat-safe fence, or by walking the cat on a harness and leash allows a more stimulating environment with the potential for more normal feline behaviors while minimizing the risks of being outdoors.» — Контролируемый доступ на улицу (вольер, безопасный забор, прогулка на шлейке и поводке) даёт стимуляцию и возможность вести себя естественнее, снижая уличные риски.
- «To improve safety from their predators, cats should be allowed outdoor access only during the day, and kept indoors or in an outdoor enclosure with indoor access at night.» — Доступ на улицу — только днём; ночью кошка дома или в вольере с доступом внутрь.
- «Cats need to be microchipped and, when appropriate, wear visible identification such as a tag.» — Кошка должна быть микрочипирована; при необходимости — видимый идентификатор (адресник).
- «There are both risks and benefits to cats living exclusively indoors, exclusively outdoors, or spending some time in each environment.» — У каждого образа жизни есть риски и польза; нет одного обязательного для всех.
- «If the environmental needs of the indoor-only cat are not adequately met, the cat may develop anxiety and stress-related illnesses or behavioral concerns may emerge.» — Если домашняя среда не удовлетворяет потребности, возможны стресс и поведенческие проблемы.
- «Individual cats have variable needs, and those needs are, in part, influenced by lifestyle.» — Потребности индивидуальны.

### O3. SPCA New Zealand — Cats in Harnesses and on Leashes

URL: https://www.spca.nz/advice-and-welfare/article/cats-in-harness-on-leashes

- «SPCA supports the walking of cats in harness provided the equipment used is appropriate, well-fitted, and secure, the cat’s physical, health, and behavioural needs are met, and the activity is stopped if the cat shows signs of stress.» — SPCA поддерживает прогулки в шлейке при подходящей, хорошо сидящей и надёжной экипировке, удовлетворённых потребностях кошки и остановке при признаках стресса.
- «SPCA recommends that cats’ suitability is assessed on a case-by-case basis, based on consideration of age, temperament, life history, and the safety and suitability of the location.» — Пригодность оценивается индивидуально: возраст, темперамент, история жизни, безопасность и подходящесть места.
- «SPCA encourages people considering training their cats to walk in harness to begin by gradually introducing the harness indoors using reward-based methods. Cat’s necks are delicate and leashes should always be attached to the harness rather than directly to a collar.» — Начинать дома, постепенно, с поощрением; шея кошки уязвима, поводок всегда крепится к шлейке, а не к ошейнику.
- «Cats are individuals and while some may enjoy walking on a harness and leash, others may find this stressful. SPCA encourages people to monitor their cat for signs of stress and stop if signs are observed.» — Кошки разные: одни любят прогулки, другим это стресс; следите за признаками стресса и останавливайтесь.
- «No harness is escape-proof, so people should ensure their cats have a reliable recall before taking them outside in harness. All cats should be microchipped, desexed and wearing a collar with the owners’ details.» — Ни одна шлейка не гарантирует от побега: нужен надёжный отклик на имя, микрочип, стерилизация и ошейник с данными владельца.
- «Cats must not be taken to National Parks or other sensitive wildlife areas.» — Нельзя брать кошек в национальные парки и уязвимые природные зоны.
- О рюкзаках с пузырём: «backpacks featuring a large perspex bubble are not recommended as the cat does not have a place to hide, causing stress. These backpacks may also be cramped and uncomfortable, have limited ventilation, and be prone to overheating.» — Рюкзаки с большим прозрачным «пузырём» не рекомендуются: кошке негде спрятаться, тесно, плохая вентиляция, риск перегрева.

### O4. PDSA — Walking a cat on a lead – is it a good idea? (24.10.2024)

URL: https://pdsa.org.uk/what-we-do/blog/walking-a-cat-on-a-lead-is-it-a-good-idea

- «the reality is most cats will feel seriously stressed by it.» — По мнению PDSA, большинство кошек серьёзно стрессуют от прогулки на поводке.
- «Cats don’t like being restrained.» / «Cats like to feel in control.» — Кошки не любят ограничения и нуждаются в ощущении контроля.
- «Always use a harness specifically designed for cats. If you choose to walk your cat on a lead, attach it to a harness made for cats, and not a collar. Cats can easily slip out of collars or may choke themselves while trying to do so, especially if they’re panicked.» — Только кошачья шлейка; поводок крепить к шлейке, а не к ошейнику: из ошейника легко выскользнуть и можно травмироваться.
- «Practice walking your cat indoors first, using treats and positive praise to slowly introduce your cat to the feeling of wearing a harness and lead.» — Сначала дома, с угощением и похвалой, постепенно.
- «avoid walking your cat on busy public roads or paths and avoid areas with heavy traffic. Similarly, keep away from places where other cats might be… Never force your cat to go to areas they’re not happy to go.» — Избегать оживлённых дорог, транспорта, мест других кошек; не заставлять идти туда, где кошке плохо.
- «Allow your cat to explore the outdoors on their terms… You should use the lead for security, rather than a means to control your cat.» — Поводок — для безопасности, а не для управления кошкой; кошка исследует в своём темпе.
- «Make sure to microchip your cat and check their details are correct.» / «check their vaccinations are too» — Проверить микрочип и вакцинацию.
- «catios are great for cats who can’t venture outside.» — Катио — хорошая альтернатива для кошек, которым улица не подходит.
- «Never force your cat to wear one if they don’t want to.» — Не заставляйте кошку носить шлейку, если ей это не нравится.

### O5. Cats Protection — Should I walk my cat on a harness and lead? (11.01.2024)

URL: https://cats.org.uk/cats-blog/should-i-walk-my-cat-on-a-harness-and-lead

- «cats are very different to dogs and will usually find being walked on a lead very stressful.» — Кошки не собаки; обычно прогулка на поводке для них стресс.
- «Use a harness specifically made for cats and make sure it fits them comfortably.» — Шлейка именно для кошек и удобно сидит.
- «attach the lead to a cat harness, not a collar. Collars can come off easily, and pulling on a collar with a lead could choke your cat.» — Поводок к шлейке, не к ошейнику: ошейник может слететь, а рывок — травмировать.
- «Do not leave the harness on your cat when you are not walking them. Remove it as soon as you return home.» — Не оставлять шлейку на кошке вне прогулки; снимать по возвращении домой.
- «If at any point your cat appears uncomfortable, go back a step. Always make sure your cat has the option to run away if they want to.» — Если кошке некомфортно — шаг назад; у неё должна оставаться возможность отойти.
- «The best place to walk your cat is in your own back garden. Then they are close to their home territory and there is less risk of them encountering any dangers.» — Лучшее место — собственный двор/сад рядом с домом; меньше рисков.
- «keep the lead slack and let your cat choose where they want to go. Avoid pulling on the lead as this will be uncomfortable for your cat.» — Поводок свободный, выбирает кошка; не тянуть.
- «Keep the walks to five to 10 minutes long, at least to begin with. Always pay attention to your cat. If they show any signs of being stressed or uncomfortable, or they want to run away, take them home straight away.» — Ориентир для начала — 5–10 минут; при стрессе или желании убежать — сразу домой.

### O6. San Francisco SPCA — Leash Training (Cats)

URL: https://sfspca.org/resource/leash-training

- «Teaching your cat to walk on a harness and leash is a great way to let your cat safely enjoy the outdoors. It can also come in handy during trips to the vet, other necessary travel, or even when safely introducing two cats to each other.» — Прогулка на шлейке — способ безопасно дать кошке улицу; навык пригодится и в поездках к ветеринару.
- «Before you get started, be sure your cat is up to date on all recommended vaccinations and has a microchip in case they get lost.» — До начала — актуальные вакцинации и микрочип.
- «Purchase a harness designed for cats… The leash attachment should be located on the back of the harness, not at the neck.» — Шлейка для кошек; крепление поводка на спине, а не на шее.
- «You should be able to slip two fingers between the harness and your cat’s body.» — Между шлейкой и телом должны проходить два пальца.
- «Leave the harness on for just a couple minutes, removing it before your cat’s interest in their rewards starts to decrease.» — Держать шлейку всего пару минут и снимать до того, как кошке надоест.
- «If they ever get upset, distract them with treats, and then remove the harness.» — Если кошка расстроилась — отвлечь угощением и снять шлейку.
- «keep the leash loose as you follow them around.» / «NEVER jerk or pop the leash. Just wait patiently.» — Поводок свободный, следовать за кошкой; никогда не дёргать.
- «Always put the harness on away from the door and carry your cat outside. Never let them walk out on their own, or they might try to dash out between walks without their harness.» — Надевать шлейку подальше от двери и выносить кошку на руках, чтобы не приучилась выбегать без шлейки.
- «Do not tie your cat’s leash to something outside and leave them… it’s best to avoid leaving your cat outdoors unattended altogether, whether they’re on a leash or not.» — Не привязывать кошку на улице и не оставлять без присмотра.
- «If your cat is stalling or crouching on a walk or tries to escape they might be scared, and going for walks is not a good way of enriching a fearful cat’s life.» — Если кошка замирает, приседает или пытается сбежать — возможно, ей страшно; прогулки не подходят пугливой кошке.

### O7. Ontario SPCA — How to teach your cat to walk on a leash (24.11.2023)

URL: https://ontariospca.ca/blog/how-to-teach-your-cat-to-walk-on-a-leash

- «outdoor activity with your cats should always be supervised. Cats left outside to roam freely typically have a lower average life expectancy due to dangers such as traffic, predators and the elements.» — Активность на улице всегда под присмотром; свободный выгул связан с опасностями (транспорт, хищники, погода).
- «Not all cats will want to walk on a leash and there should be very close monitoring of fear, anxiety and stress. Always attach the lightweight leash to the harness and never to the cat’s collar.» — Не все кошки захотят гулять; внимательно следить за страхом, тревогой и стрессом; лёгкий поводок — к шлейке, никогда к ошейнику.
- «The cat should be familiar with wearing a harness… and should be comfortable wearing a harness for 5+ minutes before starting leash training.» — Ориентир: кошка уже спокойно носит шлейку 5+ минут, прежде чем переходить к поводку.
- «Keep walks very short 3-5 min to start and always monitor your cat’s fear, anxiety and stress levels. Be aware that there are many factors that can frighten the cat such as loud noises, wind, open space, etc.» — Ориентир для начала — 3–5 минут; следить за страхом/тревогой/стрессом (шум, ветер, открытое пространство).

### O8. AAFP/ISFM — Feline-Friendly Handling Guidelines (2011)

URL: https://pmc.ncbi.nlm.nih.gov/articles/PMC11107994/

- «Carriers provide safety for both client and cat during transport, and often give a cat a sense of security by being hidden in a secure, closed container.» — Переноска безопасна для человека и кошки при перевозке и даёт чувство защищённости.
- «The goal is for the cat to learn to associate the carrier with positive experiences and routinely enter it voluntarily. Make the carrier a familiar part of furniture at home, with soft bedding for comfort.» — Цель — чтобы кошка добровольно входила в переноску; она должна быть привычным предметом мебели дома с мягкой подстилкой.
- «Open the carrier and place familiar bedding, a toy and/or treat inside. Encourage the cat to enter the carrier voluntarily. Do not chase the cat to get it into the carrier.» — Знакомая подстилка, игрушка, угощение; не гоняться за кошкой.
- «During travel secure the carrier by placing it on the floor or by using a seatbelt, because a moving carrier can frighten the cat. Placing a towel over the carrier can prevent visual arousal.» — В транспорте закрепить переноску (пол/ремень), можно накрыть полотенцем.
- «Cats often respond to confrontation by avoidance or hiding» / «A cat that ‘freezes’ is signaling that it is anxious or uncomfortable.» — Замирание — сигнал тревоги или дискомфорта.
- «Most cats prefer the head and neck for physical touch. Cats may become upset and even aggressive when people try to pet them in other areas» — Большинство кошек предпочитают прикосновения к голове и шее; к другим зонам могут относиться плохо.

---

## 4. Квест «Шерсть вокруг!» — готовый черновик

### Паспорт квеста

- `questId` (предложение): `coat-care`
- `title`: «Шерсть вокруг!»
- Подзаголовок: «Расчёска, шерсть и немного терпения»
- Тёплый образ: солнечное пятно на любимом пледе, мягкая расчёска, пушистый бок и кошка, которая сама подставляет щёку под ласковые движения. Тема: шерсть / расчёска / кошка. Эмодзи для UI: 🪮🐈✨ (допустимы уместные эмодзи).
- `contentStatus`: `educational_draft`; `expertApproved`: `false`; `policyStatus`: `pending_expert_review`
- `rules`: `{ "observationDurationMs": null, "repeatLimit": null, "achievementCriteria": null }`

### L1 — «Осмотр шерсти»

- `brief.now`: «Этап 1 из 4 · «Осмотр шерсти»»
- `brief.todo`: «Осмотрите шерсть и кожу котика в спокойной обстановке и сфотографируйте шерсть. Затем отметьте наблюдения и ответьте на мини-вопрос.»
- `brief.result`: «Фото шерсти, отметка об осмотре и ответ на вопрос — затем проверка шага.»
- `instruction`: «В спокойной обстановке осмотрите шерсть и кожу котика: есть ли колтуны, залысины, покраснения, ранки или следы расчёсов. Не удерживайте котика силой. Сфотографируйте шерсть при хорошем свете и отметьте, что заметили.»
- `rationale`: «Осмотр помогает вовремя заметить, что шерсть в порядке, а изменения кожи и шерсти — повод обратиться к ветеринару. Фото не заменяет осмотр и не ставит диагноз.»
- `criterion`: «Самопроверка владельца по осмотру; ориентир, не экспертный порог.»
- `candidateEvidenceKinds`: `["coat_photo", "coat_checklist", "knowledge_check"]`
- Чек-лист `coat_checklist` (пункты для интерфейса):
  1. «Котик спокоен и сам подпускает к себе»
  2. «Шерсть осмотрена при хорошем свете»
  3. «Видимых колтунов и спутанных участков нет (или я отметил(а), где они есть)»
  4. «На коже нет заметных ранок, покраснений и залысин (или я отметил(а), что заметил(а))»
  5. «Если что-то насторожило — я знаю, что показать котика ветеринару»
- `theory`:
  - `question`: «Когда лучше осмотреть и расчесать котика?»
  - `options`:
    - `a`: «Когда он расслаблен и сам подпускает к себе»
    - `b`: «Когда он резко проснулся и вырывается»
    - `c`: «Всегда, даже если он шипит и убегает»
  - `correctOptionId`: `a`
  - `explanation`: «Начинайте, когда котик спокоен и сам выбирает контакт: принуждение и наказание не нужны. При осмотре шерсти и кожи легко заметить колтуны, залысины, ранки и покраснения. Если шерсть резко изменилась или котик нервничает — покажите его ветеринару. Источники: RSPCA; ASPCA; PDSA.»

### L2 — «Своя расчёска»

- `brief.now`: «Этап 2 из 4 · «Своя расчёска»»
- `brief.todo`: «Подберите инструмент под шерсть котика, опишите его и сфотографируйте. Затем ответьте на мини-вопрос.»
- `brief.result`: «Фото инструмента, описание и ответ на вопрос — затем проверка шага.»
- `instruction`: «Подберите расчёску или комбинацию инструментов под шерсть котика: для длинной — гребень с широкими зубьями и сликер, для короткой — мягкую щётку, металлический гребень или рукавицу. Сфотографируйте инструмент и коротко опишите, почему выбрали его.»
- `rationale`: «Подходящий инструмент делает уход бережнее. Колтуны не вырезают ножницами — есть риск порезать кожу; для этого подойдёт специальный гребень и аккуратность.»
- `criterion`: «Самопроверка выбора инструмента; ориентир, не экспертный порог.»
- `candidateEvidenceKinds`: `["tool_photo", "equipment_answers", "knowledge_check"]`
- Подсказка/placeholder для `equipment_answers`: «Например: «Короткая шерсть, мягкая щётка и металлический гребень; колтунов нет».»
- `theory`:
  - `question`: «Какая расчёска подойдёт длинношёрстному котику?»
  - `options`:
    - `a`: «Сликер и гребень с широкими зубьями, чтобы аккуратно разбирать колтуны»
    - `b`: «Обычные ножницы, чтобы вырезать колтуны»
    - `c`: «Любая щётка для собак — разницы нет»
  - `correctOptionId`: `a`
  - `explanation`: «Для длинной шерсти подходят сликер и гребень с широкими зубьями; колтуны разбирают бережно, а не вырезают ножницами — есть риск поранить кожу. Для короткой шерсти удобны мягкая щётка, пуходёрка или рукавица. Инструмент подбирают под тип шерсти. Источники: RSPCA; PDSA; ASPCA.»

### L3 — «Первые штрихи»

- `brief.now`: «Этап 3 из 4 · «Первые штрихи»»
- `brief.todo`: «Проведите короткую сессию расчёсывания в направлении роста шерсти, отметьте, как котик отреагировал, и запишите наблюдение. Затем ответьте на мини-вопрос.»
- `brief.result`: «Отметка о сессии, наблюдение или «Пока неизвестно» и ответ на вопрос — затем проверка шага.»
- `instruction`: «В спокойный момент проведите первые короткие движения расчёской или гребнем по росту шерсти — начните с нескольких штрихов. Похвалите котика и дайте угощение. Отметьте, что удалось сделать, и запишите только то, что заметили: как котик отреагировал, где ему спокойно, а где не нравится.»
- `rationale`: «Короткие сессии и похвала помогают котику привыкнуть к расчёске. Наблюдение важнее, чем «расчесать всё за один раз»; если котик показывает дискомфорт — сессию лучше закончить.»
- `criterion`: «Условия оценки ожидают экспертного согласования; ориентир, не экспертный порог.»
- `candidateEvidenceKinds`: `["grooming_mark", "observations", "knowledge_check"]`
- `grooming_mark`: отметка «Провели короткую сессию расчёсывания» / «Пока не проводили — «Пока неизвестно»».
- Подсказка/placeholder для `observations`: «Например: «Спокойно дал расчесать спину и бока; дёрнул хвостом, когда дотронулись до живота, — остановились».»
- `theory`:
  - `question`: «Котик начал дёргать хвостом и прижимать уши во время расчёсывания. Что сделать?»
  - `options`:
    - `a`: «Продолжить, пока не расчешу всё»
    - `b`: «Спокойно закончить сессию и вернуться к ней позже»
    - `c`: «Придержать котика, чтобы не убежал»
  - `correctOptionId`: `b`
  - `explanation`: «Короткие регулярные сессии лучше долгих. Если котик дёргает хвостом, прижимает уши, рычит или шипит — закончите сессию, похвалите его и при желании дайте угощение. Не удерживайте силой; начинайте с нескольких мягких движений по росту шерсти. Источники: RSPCA; PDSA; ASPCA.»

### L4 — «Привычка и уход»

- `brief.now`: «Этап 4 из 4 · «Привычка и уход»»
- `brief.todo`: «Повторите короткую сессию расчёсывания, сфотографируйте шерсть после и запишите наблюдение. Затем ответьте на мини-вопрос.»
- `brief.result`: «Фото шерсти после расчёсывания, наблюдение и ответ на вопрос — затем проверка шага.»
- `instruction`: «Повторите короткую сессию расчёсывания, когда котик спокоен. Осмотрите шерсть после: нет ли колтунов, покраснений и раздражения. Сфотографируйте шерсть и запишите наблюдение. Если котик нервничает — закончите и попробуйте позже.»
- `rationale`: «Регулярность важнее длительности одной сессии; фото показывает только один момент и не доказывает регулярность. Если колтуны или изменения кожи сохраняются — обратитесь к ветеринару.»
- `criterion`: «Срок наблюдения и критерий освоения не заданы; ориентир, не экспертный порог.»
- `candidateEvidenceKinds`: `["coat_photo", "observations", "knowledge_check"]`
- `theory`:
  - `question`: «На какой ориентир по частоте расчёсывания опираться?»
  - `options`:
    - `a`: «Длинношёрстных — примерно каждый день, короткошёрстных — регулярно (ориентир 1–2 раза в неделю), с поправкой на реакцию котика»
    - `b`: «Только когда шерсть уже свалялась в колтуны»
    - `c`: «Никогда: кошки справляются сами»
  - `correctOptionId`: `a`
  - `explanation`: «Источники дают близкие, но разные ориентиры: длинношёрстных кошек расчёсывают примерно каждый день, короткошёрстных — регулярно (от одного раза в неделю до двух раз в неделю). Это учебный ориентир, а не экспертный порог: подстраивайтесь под шерсть и настроение котика. Регулярное расчёсывание уменьшает количество проглоченной шерсти и риск колтунов. Источники: PDSA; RSPCA; ASPCA; Cornell Feline Health Center.»

### Критерии финального разбора (reviewCriteria)

| ID | `label` | `allowedEvidenceKinds` | `requiredEvidenceKinds` |
| --- | --- | --- | --- |
| W01 | «Шерсть и кожа на фото выглядят без явных колтунов, залысин, ранок и покраснений; при сомнениях — к ветеринару» | `["coat_photo"]` | `["coat_photo"]` |
| W02 | «Инструмент подобран под тип шерсти (гребень, сликер, мягкая щётка, рукавица)» | `["tool_photo", "equipment_answers"]` | `["equipment_answers"]` |
| W03 | «Во время расчёсывания котик спокоен; при признаках дискомфорта сессия остановлена» | `["grooming_mark", "observations"]` | `["observations"]` |
| W04 | «Расчёсывание в направлении роста шерсти, без грубого выдёргивания колтунов и без ножниц» | `["observations", "coat_photo"]` | `["observations"]` |
| W05 | «Есть отметка о короткой сессии ухода; владелец понимает, что регулярность важнее длительности» | `["grooming_mark", "observations"]` | `["grooming_mark"]` |
| W06 | «Владелец замечает изменения шерсти/кожи и знает тревожные признаки, при которых нужен ветеринар» | `["coat_checklist", "observations", "knowledge_check"]` | `["knowledge_check"]` |

### Безопасная остановка и предупреждения (шерсть)

- Не начинайте сессию, если котик раздражён, вырывается, спрятался или видно, что прикосновение причиняет боль. PDSA относит «signs of pain, such as not wanting to be touched» к признакам, с которыми стоит обратиться к ветеринару.
- Остановите сессию, если котик подёргивается, машет хвостом, рычит или шипит (RSPCA). Если котик активно сопротивляется и есть риск травмы для него или вас — обратитесь к грумеру или ветеринару (ASPCA).
- Не вырезайте колтуны ножницами: RSPCA предупреждает о риске порезать кожу; используйте специальный гребень и действуйте бережно.
- Обратитесь к ветеринару, если заметили залысины, заметную потерю шерсти, постоянные расчёсы, покраснения, ранки, шишки, изменения состояния шерсти, зуд или беспокойство (ASPCA; RSPCA; PDSA). Об изменениях кожи и шерсти ASPCA пишет: «You should visit your vet for an exam as soon as you notice any abnormality in your pet’s skin».
- Внезапное прекращение груминга у пожилой кошки может быть признаком проблемы со здоровьем (Cornell). Колтуны могут быть болезненными и вести к проблемам кожи (ASPCA).
- Если после регулярного расчёсывания проблемы с шерстью/комками шерсти сохраняются, обсудите это с ветеринаром (ASPCA, Cornell). Не назначайте самостоятельно лекарства, слабительные или «средства от комков шерсти» — в квесте только рекомендация обратиться к специалисту.
- Cornell: при вялости и отказе от еды более суток, повторных эпизодах безрезультатной рвоты — срочно к ветеринару; частые покашливания могут быть признаком респираторного заболевания, а не «комка шерсти». Не ставьте диагноз по симптомам.

---

## 5. Квест «На улице» — готовый черновик

### Паспорт квеста

- `questId` (предложение): `outdoor-safety`
- `title`: «На улице»
- Подзаголовок: «Шлейка, поводок и выбор котика»
- Тёплый образ: тихий дворик у дома, мягкая шлейка на спине, лёгкий поводок провисает, а кошка сама выбирает шаг и нюхает траву. Рядом — переноска как тихое убежище, если захочется вернуться. Тема: улица / шлейка / безопасность. Эмодзи для UI: 🐾🌿🧭.
- `contentStatus`: `educational_draft`; `expertApproved`: `false`; `policyStatus`: `pending_expert_review`
- `rules`: `{ "observationDurationMs": null, "repeatLimit": null, "achievementCriteria": null }`

### L1 — «Дом — его территория»

- `brief.now`: «Этап 1 из 4 · «Дом — его территория»»
- `brief.todo`: «Осмотрите домашние места котика: есть ли тихое укрытие, высокие полки и игры. Сфотографируйте любимое место и отметьте условия. Затем ответьте на мини-вопрос.»
- `brief.result`: «Фото домашнего уголка, чек-лист и ответ на вопрос — затем проверка шага.»
- `instruction`: «Осмотрите дом глазами котика: есть ли тихое место, где можно спрятаться, высокие полки или домик, игрушки и место для царапания. Сфотографируйте любимое безопасное место котика и отметьте выполненные условия. Если котик часто прячется или боится — не торопитесь с улицей.»
- `rationale`: «Уличный опыт начинается с ощущения контроля и безопасности дома. Кошке не обязательно выходить на улицу: прогулка — вариант для подходящей кошки, а не обязанность.»
- `criterion`: «Самопроверка владельца по условиям дома; ориентир, не экспертный порог.»
- `candidateEvidenceKinds`: `["safe_place_photo", "home_checklist", "knowledge_check"]`
- Чек-лист `home_checklist` (пункты для интерфейса):
  1. «Есть тихое укрытие, где котика не беспокоят»
  2. «Есть высокое место или полка для наблюдения»
  3. «Есть игрушки и возможность играть с человеком»
  4. «Есть место для царапания»
  5. «Котик дома спокоен: сам выходит, играет или отдыхает на виду (если пока неясно — отметить «Пока неизвестно»)»
- `theory`:
  - `question`: «Зачем котику сначала обустроить дом, если мы думаем про улицу?»
  - `options`:
    - `a`: «Чтобы дома было где спрятаться, играть и чувствовать себя в безопасности — это важно само по себе»
    - `b`: «Чтобы котик сам захотел гулять на поводке»
    - `c`: «Это не нужно: улица важнее»
  - `correctOptionId`: `a`
  - `explanation`: «Безопасное место, высокие полки, игры и укрытия нужны котику каждый день. Доволен ли он дома и готов ли он к улице, решает он сам: кошка может отлично жить дома, а прогулка на шлейке — не обязанность для всех. Источники: AAFP/ISFM 2013; AAFP 2024; SPCA NZ.»

### L2 — «Шлейка по фигуре»

- `brief.now`: «Этап 2 из 4 · «Шлейка по фигуре»»
- `brief.todo`: «Проверьте шлейку и поводок, сфотографируйте их и опишите посадку. Затем ответьте на мини-вопрос.»
- `brief.result`: «Фото шлейки, описание и ответ на вопрос — затем проверка шага.»
- `instruction`: «Возьмите шлейку для кошек и лёгкий поводок. Проверьте, что поводок крепится к шлейке (обычно на спине), а не к ошейнику. Приложите шлейку к котику или примерьте на пару минут: между шлейкой и телом должны проходить два пальца. Сфотографируйте шлейку и опишите посадку.»
- `rationale`: «Кошачья шлейка с креплением поводка на спине безопаснее ошейника: шея кошки уязвима, а из ошейника легко выскользнуть. Помните, что ни одна шлейка не гарантирует от побега.»
- `criterion`: «Самопроверка готовности экипировки; ориентир, не экспертный порог.»
- `candidateEvidenceKinds`: `["harness_photo", "equipment_answers", "knowledge_check"]`
- Подсказка/placeholder для `equipment_answers`: «Например: «Шлейка для кошек, поводок лёгкий, крепится на спине; между шлейкой и телом проходят два пальца».»
- `theory`:
  - `question`: «Что подойдёт для безопасной прогулки?»
  - `options`:
    - `a`: «Шлейка специально для кошек, поводок крепится к шлейке, а не к ошейнику»
    - `b`: «Ошейник с поводком — так удобнее вести»
    - `c`: «Шлейка для маленьких собак»
  - `correctOptionId`: `a`
  - `explanation`: «Берите шлейку, сшитую для кошек. Поводок крепят к шлейке, а не к ошейнику: кошки легко выскальзывают из ошейников и могут травмироваться, если потянуть. Шлейка не даёт стопроцентной гарантии от побега, поэтому нужны микрочип и присмотр. Источники: PDSA; SPCA NZ; SF SPCA; Ontario SPCA.»

### L3 — «Примерка без спешки»

- `brief.now`: «Этап 3 из 4 · «Примерка без спешки»»
- `brief.todo`: «Познакомьте котика со шлейкой дома: короткая примерка, похвала и угощение. Отметьте, как прошло, и запишите наблюдение. Затем ответьте на мини-вопрос.»
- `brief.result`: «Отметка о примерке, наблюдение или «Пока неизвестно» и ответ на вопрос — затем проверка шага.»
- `instruction`: «Дома, в тихой комнате, дайте котику понюхать шлейку и угостите. Наденьте шлейку без поводка на пару минут, пока котик ест угощение или играет; снимите до того, как он начнёт нервничать. Если котик спокоен, пристегните лёгкий поводок и дайте ему повиснуть, следуя за котиком без натяжения. Отметьте, что получилось, и запишите наблюдение.»
- `rationale`: «Знакомство со шлейкой и поводком идёт маленькими шагами дома, с наградой и без принуждения; котик сам выбирает темп. Ориентир Ontario SPCA: спокойно носить шлейку 5+ минут, прежде чем переходить к поводку. Это ориентир, а не экспертный порог.»
- `criterion`: «Сроки и критерии освоения ожидают согласования; ориентир, не экспертный порог.»
- `candidateEvidenceKinds`: `["harness_mark", "observations", "knowledge_check"]`
- `harness_mark`: отметка «Примеряли шлейку дома» / «Пока не примеряли — «Пока неизвестно»».
- Подсказка/placeholder для `observations`: «Например: «Шлейку понюхал, надели на минуту — сидел спокойно, получил угощение. Поводок пока не пристёгивали».»
- `theory`:
  - `question`: «Котик замер, прижал уши и пытается снять шлейку. Что делать?»
  - `options`:
    - `a`: «Снять шлейку, успокоить и вернуться к шагу позже»
    - `b`: «Продолжать, пока не привыкнет»
    - `c`: «Придержать и надеть шлейку посильнее»
  - `correctOptionId`: `a`
  - `explanation`: «Замирание, прижатые уши, попытки вырваться — признаки страха или дискомфорта. Не удерживайте котика силой: снимите шлейку, дайте угощение и сделайте шаг назад. Если котик снова и снова боится шлейки, прогулки ему не подходят — это нормально, предложите безопасные альтернативы дома. Источники: SF SPCA; Ontario SPCA; AAFP/ISFM 2011; Cats Protection.»

### L4 — «Первый выход»

- `brief.now`: «Этап 4 из 4 · «Первый выход»»
- `brief.todo`: «Если котик спокоен в шлейке и на поводке дома, выйдите ненадолго в тихое знакомое место. Отметьте, как прошло, и запишите наблюдение. Затем ответьте на мини-вопрос.»
- `brief.result`: «Отметка о выходе или «Пока неизвестно», наблюдение и ответ на вопрос — затем проверка шага.»
- `instruction`: «Убедитесь, что котик спокоен в шлейке и на поводке дома. Вынесите его на улицу на руках или в переноске — так он не выскользнет в дверях. Выберите тихое знакомое место вдали от дорог, собак и других кошек, в светлое время суток. Держите поводок свободно и позволяйте котику самому выбирать, куда идти; если он замирает или пугается — сразу домой. Не оставляйте котика на улице одного и не привязывайте поводок. Если прогулка ему не понравилась, это нормально: безопасные альтернативы — вид из окна, игры дома, катио или огороженный безопасный двор.»
- `rationale`: «Улица — не обязанность. Контролируемый выход полезен только если котик спокоен и сам исследует; принуждение недопустимо. PDSA и Cats Protection вообще не рекомендуют прогулки на поводке большинству кошек. Источники дают стартовые ориентиры продолжительности (3–5 минут у Ontario SPCA; 5–10 минут у Cats Protection), но это не критерий освоения.»
- `criterion`: «Срок наблюдения и критерий освоения не заданы; ориентир, не экспертный порог.»
- `candidateEvidenceKinds`: `["outside_mark", "observations", "knowledge_check"]`
- `outside_mark`: отметка «Выходили на улицу в шлейке и на поводке» / «Пока не выходили или решили не ходить — «Пока неизвестно»».
- Подсказка/placeholder для `observations`: «Например: «Вышли во двор на 3 минуты: котик посидел у крыльца, понюхал траву, спокойно вернулись домой. На шум машин насторожился — больше не приближались».»
- `theory`:
  - `question`: «Котик на улице присел, дрожит и пытается вырваться из шлейки. Как поступить?»
  - `options`:
    - `a`: «Спокойно взять на руки или посадить в переноску и вернуться домой, не заставлять идти дальше»
    - `b`: «Потянуть за поводок, чтобы пошёл быстрее»
    - `c`: «Отпустить побегать без поводка, чтобы успокоился»
  - `correctOptionId`: `a`
  - `explanation`: «Если котик замирает, приседает, дрожит или пытается сбежать — он не в настроении гулять. Спокойно вернитесь домой (можно взять на руки или посадить в переноску), не тяните и не наказывайте. На улицу выходят только под присмотром, на шлейке и поводке; оставлять котика привязанным или без присмотра нельзя. Источники: SF SPCA; Ontario SPCA; SPCA NZ; PDSA; Cats Protection.»

### Критерии финального разбора (reviewCriteria)

| ID | `label` | `allowedEvidenceKinds` | `requiredEvidenceKinds` |
| --- | --- | --- | --- |
| O01 | «Шлейка подобрана для кошек и сидит по фигуре: между шлейкой и телом проходят два пальца» | `["harness_photo", "equipment_answers"]` | `["harness_photo", "equipment_answers"]` |
| O02 | «Поводок пристёгнут к шлейке, а не к ошейнику» | `["equipment_answers", "harness_photo"]` | `["equipment_answers"]` |
| O03 | «Котик спокоен при примерке и/или выходе; при признаках страха активность остановлена» | `["harness_mark", "outside_mark", "observations"]` | `["observations"]` |
| O04 | «Выход на улицу только под присмотром и на поводке; котик не оставлен один и не привязан» | `["outside_mark", "observations"]` | `["outside_mark"]` |
| O05 | «Котик сам выбирает темп, поводок не натянут, нет рывков и принуждения» | `["observations", "outside_mark"]` | `["observations"]` |
| O06 | «Место и время безопасны: тихое знакомое место, светлое время суток, вдали от дорог, собак и других кошек» | `["outside_mark", "observations"]` | `["observations"]` |
| O07 | «Дома есть безопасное место и альтернативы, если котику не подходит улица (переноска, окно, игры, катио)» | `["home_checklist", "safe_place_photo", "observations"]` | `["home_checklist"]` |

### Безопасная остановка и предупреждения (улица)

- **Не начинайте выход**, если котик не привит по рекомендации ветеринара, не микрочипирован, не обработан от паразитов или плохо себя чувствует: SF SPCA просит убедиться в актуальных вакцинациях и наличии микрочипа; PDSA — проверить микрочип и вакцинацию; AAFP 2024 — микрочип и видимую идентификацию. Конкретные сроки вакцинации не выдумываем — их обсуждают с ветеринаром.
- **Не начинайте**, если котик дома боится шлейки, вырывается, прячется или проявляет сильный страх. SPCA NZ: пригодность оценивается индивидуально; Cats Protection и PDSA: не заставлять, если кошке не нравится. AAFP/ISFM 2011: замирание — сигнал тревоги или дискомфорта.
- **Остановите прогулку и вернитесь домой**, если котик замирает, приседает, дрожит, прижимает уши, подёргивает хвостом, рычит/шипит, пытается вырваться или убежать (SPCA NZ; Ontario SPCA; SF SPCA; Cats Protection; AAFP/ISFM 2011). Не тяните поводок и не наказывайте.
- **Только под присмотром, на шлейке и поводке.** Не оставляйте кошку на улице одну и не привязывайте поводок (SF SPCA). Свободный выгул связан с риском транспорта, хищников и травм (Ontario SPCA; AAFP 2024; ASPCA General Cat Care).
- **Избегайте** оживлённых дорог, транспорта, собак, других кошек и шумных мест (PDSA; Cats Protection); не берите кошку в национальные парки и уязвимые природные зоны (SPCA NZ). Выходите днём, ночью — дома или в безопасном вольере (AAFP 2024).
- **Экипировка:** только кошачья шлейка, поводок крепится к шлейке, не к ошейнику; между шлейкой и телом проходят два пальца; не оставляйте шлейку на кошке вне прогулки (PDSA; SPCA NZ; SF SPCA; Cats Protection). Шлейка не защищает от побега на 100% — нужен микрочип, адресник и надёжный отклик на имя (SPCA NZ; AAFP 2024).
- **Не используйте рюкзаки с прозрачным «пузырём»** для переноски/прогулки: кошке негде спрятаться, тесно, плохая вентиляция, риск перегрева (SPCA NZ). Переноска должна быть надёжной, с возможностью укрыться и знакомым запахом (AAFP/ISFM 2013, 2011).
- **Травма, укус, побег:** если кошка выскользнула, поранилась или встретилась с собакой/другой кошкой — не продолжайте прогулку; при травме или ухудшении состояния обратитесь к ветеринару. Не пытайтесь лечить самостоятельно.
- **Если прогулка не подходит** — это нормальный результат, а не провал: предложите домашнее обогащение, место у окна, катио или безопасный огороженный двор (SPCA NZ; PDSA; Cats Protection; AAFP/ISFM 2013). Приучение к переноске и визиты к ветеринару — отдельная полезная задача (AAFP/ISFM 2011; RSPCA UK).

---

## 6. Предлагаемые статические подсказки (черновик для `stepCopy.ts`)

Не редактировалось; тексты-предложения для будущей реализации.

### «Шерсть вокруг!»

- L1: «Начнём с осмотра: спокойно посмотри шерсть и кожу котика при хорошем свете. Если что-то насторожило — покажем ветеринару. 🪮»
- L2: «Теперь инструмент. Длинной шерсти подойдут гребень с широкими зубьями и сликер, короткой — мягкая щётка, гребень или рукавица. Колтуны не вырезаем ножницами. ✨»
- L3: «Первые штрихи — коротко и по росту шерсти. Котик дёргает хвостом, рычит или шипит? Заканчиваем и возвращаемся позже. 🐈»
- L4: «Регулярность важнее длительности: длинношёрстных ориентируют на ежедневный уход, короткошёрстных — на регулярный, 1–2 раза в неделю. Это ориентир, а не строгий порог. ✨»

Подсказки к свидетельствам:

- `coat_photo`: «Сфотографируйте шерсть при хорошем свете так, чтобы было видно состояние шерсти и кожи. Если есть колтуны или залысины — их тоже лучше показать ветеринару.»
- `coat_checklist`: «Отметьте только то, что действительно заметили. Если не уверены — можно выбрать «Пока неизвестно».»
- `tool_photo`: «Сфотографируйте расчёску или гребень, который выбрали для котика.»
- `equipment_answers`: «Опишите тип шерсти и выбранный инструмент. Например: «Короткая шерсть, мягкая щётка и металлический гребень».»
- `grooming_mark`: «Отметьте, если провели короткую сессию расчёсывания. Если ещё не проводили — можно выбрать «Пока неизвестно».»
- `observations`: «Запишите только то, что заметили: как котик отреагировал, где ему спокойно, а где не нравится. Если наблюдений пока нет — можно выбрать «Пока неизвестно».»
- `knowledge_check`: «Выберите один ответ. Если ошибётесь, можно выбрать другой вариант и ответить снова.»

### «На улице»

- L1: «Сначала дом: тихое укрытие, высокие полки, игры и место для царапания. Это важно само по себе, даже если на улицу вы не пойдёте. 🐾»
- L2: «Теперь экипировка: только кошачья шлейка, поводок крепится к ней, а не к ошейнику. Между шлейкой и телом должны проходить два пальца.»
- L3: «Примеряем дома, коротко и с угощением. Котик замер или пытается снять шлейку? Снимаем и пробуем позже, без принуждения. 🌿»
- L4: «На улицу — только на шлейке и поводке, под присмотром, в тихом знакомом месте. Если котику страшно или не нравится — это нормально: есть окно, игры и катио. 🧭»

Подсказки к свидетельствам:

- `safe_place_photo`: «Сфотографируйте любимое безопасное место котика: укрытие, полку или домик, где он отдыхает.»
- `home_checklist`: «Отметьте условия, которые уже есть дома. Если что-то пока неясно — можно выбрать «Пока неизвестно».»
- `harness_photo`: «Сфотографируйте шлейку и поводок. По фото оценить посадку можно ограниченно, поэтому опишите её словами.»
- `equipment_answers`: «Опишите шлейку и крепление поводка. Например: «Шлейка для кошек, поводок крепится на спине, между шлейкой и телом проходят два пальца».»
- `harness_mark`: «Отметьте, если примеряли шлейку дома. Если ещё не примеряли — можно выбрать «Пока неизвестно». 🐾»
- `outside_mark`: «Отметьте, если выходили на улицу в шлейке и на поводке. Если не выходили или решили не ходить — можно выбрать «Пока неизвестно». 🌿»
- `observations`: «Запишите только то, что заметили: как котик отреагировал, где ему было спокойно, а где тревожно. Если наблюдений пока нет — можно выбрать «Пока неизвестно».»
- `knowledge_check`: «Выберите один ответ. Если ошибётесь, можно выбрать другой вариант и ответить снова.»

---

## 7. Спорно, противоречиво или отсутствует в источниках

1. **Прогулки на шлейке — не для всех кошек и не консенсус организаций.** PDSA (2024) и Cats Protection (2024) прямо не рекомендуют прогулки на поводке большинству кошек из-за стресса, ограничения свободы, привязанности к территории, собак и риска побега. AAFP/ISFM 2013, AAFP 2024, SPCA NZ, SF SPCA и Ontario SPCA считают контролируемый доступ на улицу (включая шлейку) допустимым при положительном обучении, свободном поводке, выборе кошки, присмотре и остановке при стрессе. В продукте нельзя подавать прогулку как норму, обязанность или «достижение»; отказ кошки — нормальный исход.
2. **Свободный доступ на улицу.** AAFP/ISFM 2013 содержит фразу «If possible, pet cats should have free access to safe places outdoors», а SPCA NZ выступает за содержание кошек дома и контролируемые альтернативы; AAFP 2024 говорит о рисках и пользе разных образов жизни и о контролируемом доступе. В квесте выбран консервативный безопасный фокус: только контролируемый выход под присмотром, без свободного выгула.
3. **Частота расчёсывания различается между источниками.** PDSA: длинношёрстных — раз в день, короткошёрстных — два раза в неделю. RSPCA: длинношёрстных — часто ежедневно, короткошёрстных — хотя бы раз в неделю. ASPCA: 1–2 расчёсывания в неделю, длинношёрстных — каждые несколько дней. Cornell — ежедневно для кошек с риском скоплений шерсти. Единого «экспертного порога» нет; в квесте это учебный ориентир.
4. **Длительность прогулки и «готовность» к поводку — стартовые ориентиры, а не критерии освоения.** Ontario SPCA: 3–5 минут на старте, спокойно носить шлейку 5+ минут перед поводком; Cats Protection: 5–10 минут для начала. Это не срок наблюдения и не критерий достижения; `rules` остаются `null`.
5. **Переноска vs шлейка.** Источники хорошо поддерживают приучение к переноске как к безопасному месту и транспорту (AAFP/ISFM 2011, 2013; RSPCA UK), но не описывают переноску как способ «гулять» с кошкой. В квесте «На улице» переноска — вспомогательное безопасное убежище/транспорт и альтернатива, а основной фокус — контролируемый выход в шлейке.
6. **«Комки шерсти» и медицинские назначения.** Cornell упоминает слабительные/средства от комков шерсти, но продукт не должен назначать лечение или препараты; в текстах только наблюдение и обращение к ветеринару. Также Cornell предупреждает, что частые покашливания могут быть не «комком шерсти», а респираторным заболеванием — не диагностируем по тексту/фото.
7. **Нет данных для точных сроков, лимитов и критериев освоения.** Ни один источник не задаёт универсальных сроков наблюдения, числа повторов или критериев освоения навыка владельцем/кошкой; всё это оставлено `null` и требует отдельного решения владельца/эксперта, если вообще будет добавляться.
8. **Даты публикации.** У части веб-страниц (ASPCA, RSPCA UK, PDSA cat health, Cornell, SPCA NZ, SF SPCA) дата публикации/обновления на странице не указана; в таблице это отмечено честно, проверка выполнена 2026-12-31.
9. **Ограничения формата.** Квест проверяет самоотчёт владельца, фото и мини-вопросы; фото не подтверждает регулярность ухода, спокойствие кошки, шум или безопасность места. Учебные критерии и тексты требуют решения владельца и, при необходимости, экспертной сверки; это не клиническая валидность.
10. **Локальные различия.** Правила вакцинации, микрочипирования, выгула и ограничения в природных зонах зависят от страны/региона (например, SPCA NZ про национальные парки, PDSA/Cats Protection про Великобританию). В российском контексте формулировки стоит проверить с ветеринаром и локальными правилами, не перенося юридические требования буквально.

---

## 8. Итог проверки

- Все URL из таблиц открыты через webfetch 2026-12-31; цитаты взяты из полученного текста страниц. Не открылись при прямом запросе: `kb.rspca.org.au` (404) и `rspcaqld.org.au` (403) — поэтому они не включены в основные источники.
- Код, `data/quest.json`, `docs/design/**`, тесты и Notion не изменялись; коммиты и push не выполнялись.
- Следующий шаг (вне рамок этого исследования): решение владельца по названиям/текстам/критериям и, при необходимости, экспертная сверка перед реализацией в `data/quest.json` и UI.

