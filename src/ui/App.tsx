import { isEducationalDraft, quest } from '../domain/quest';

export function App() {
  const educational = isEducationalDraft(quest);

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Спаси друга — на главную">
          <span className="brand-mark" aria-hidden="true">✳</span>
          <span>спаси друга</span>
        </a>
        <span className="profile-chip"><span aria-hidden="true">♡</span> мой профиль</span>
      </header>

      <section className="hero" id="top" aria-labelledby="welcome-title">
        <div className="hero-copy">
          <p className="eyebrow">МЯГКИЙ СТАРТ ДЛЯ ВАС И ПИТОМЦА</p>
          <h1 id="welcome-title">Большая дружба<br />начинается с малого</h1>
          <p className="hero-description">
            Небольшие понятные шаги помогут освоиться вместе. Начнём с знакомства —
            без спешки и обязательных ответов.
          </p>
          <a className="primary-button" href="#quest">
            Начать знакомство <span aria-hidden="true">→</span>
          </a>
          <p className="privacy-note"><span aria-hidden="true">⌑</span> Учебная версия · реальные данные не нужны</p>
        </div>
        <div className="hero-art" role="img" aria-label="Иллюстрация: кот рядом с уютным домиком">
          <div className="sun-orbit" />
          <div className="plant plant-left"><i /><i /><i /><b /></div>
          <div className="plant plant-right"><i /><i /><i /><b /></div>
          <div className="house">
            <div className="roof" />
            <div className="house-front"><span className="door" /></div>
          </div>
          <div className="cat">
            <span className="cat-ear ear-left" /><span className="cat-ear ear-right" />
            <span className="cat-face"><i className="eye eye-left" /><i className="eye eye-right" /><i className="nose" /><i className="muzzle" /></span>
            <span className="cat-body" /><span className="cat-tail" />
          </div>
          <span className="sparkle sparkle-one">✦</span><span className="sparkle sparkle-two">✧</span>
        </div>
      </section>

      <section className="quest-card" id="quest" aria-labelledby="quest-title">
        <div className="quest-heading">
          <div>
            <p className="eyebrow">ВАШ ПЕРВЫЙ КВЕСТ</p>
            <h2 id="quest-title">{quest.title}</h2>
          </div>
          <span className="quest-icon" aria-hidden="true">⌂</span>
        </div>
        <p className="quest-copy">Маршрут включает четыре учебных этапа. Их содержание ожидает экспертной проверки.</p>
        <ol className="stage-list" aria-label="Этапы квеста">
          {quest.stages.map((stage, index) => (
            <li className={index === 0 ? 'stage active' : 'stage'} key={stage}>
              <span className="stage-dot">{index === 0 ? '1' : ''}</span>
              <span className="stage-name">{['Уютный уголок', 'Подходящий лоток', 'Первое знакомство', 'Закрепление'][index]}</span>
              <span className="stage-state">{index === 0 ? 'Далее' : 'Впереди'}</span>
            </li>
          ))}
        </ol>
        {educational && <p className="learning-badge">Учебный прототип · сценарий ожидает экспертной проверки</p>}
        <button className="secondary-button" type="button" disabled>
          Продолжить <span aria-hidden="true">→</span>
        </button>
      </section>

      <footer className="site-footer">
        <span>Бережно к питомцу, шаг за шагом</span>
        <span>Учебная версия · v0.1</span>
      </footer>
    </main>
  );
}
