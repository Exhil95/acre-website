(() => {
  const byId = id => document.getElementById(id);
  const status = byId('review-status');
  const message = (target, text, error = false) => {
    target.textContent = text;
    target.classList.toggle('error', error);
  };
  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  async function request(body, before) {
    const url = new URL('/reviews.php', location.origin);
    if (before) url.searchParams.set('before', before);
    let response, data;
    try {
      response = await fetch(url, {
        method: body ? 'POST' : 'GET', body,
        headers: {Accept: 'application/json'}, cache: 'no-store',
        signal: AbortSignal.timeout(20000)
      });
      data = await response.json();
    } catch {
      throw new Error('Brak odpowiedzi serwera. Spróbuj ponownie za chwilę.');
    }
    if (!response.ok || !data.ok) throw new Error(data.message || 'Nie udało się wykonać operacji.');
    return data;
  }
  function card(review) {
    const article = element('article', '', 'review-card');
    const stars = element('span', '★'.repeat(review.rating), 'review-stars');
    stars.append(element('span', '☆'.repeat(5 - review.rating), 'unfilled'));
    stars.setAttribute('role', 'img');
    stars.setAttribute('aria-label', 'Ocena ' + review.rating + ' z 5');
    const meta = element('div');
    const date = element('time', new Date(review.date + 'T12:00:00').toLocaleDateString('pl-PL'));
    date.dateTime = review.date;
    meta.append(element('strong', review.author), date);
    article.append(stars, element('p', review.comment), meta);
    return article;
  }
  function moderation() {
    const token = location.hash.slice(1);
    history.replaceState(null, '', location.pathname);
    if (!/^[a-f0-9]{64}$/.test(token)) {
      message(status, 'Otwórz pełny link z wiadomości ACRE.', true);
      return;
    }
    const actions = byId('review-actions');
    const preview = byId('review-preview');
    const buttons = actions.querySelectorAll('button');
    async function decide(action) {
      buttons.forEach(button => button.disabled = true);
      message(status, 'Proszę czekać…');
      try {
        const data = await request(new URLSearchParams({action, token}));
        if (action === 'preview') {
          preview.replaceChildren(card(data.review));
          actions.hidden = false;
          if (data.published) {
            buttons[0].hidden = true;
            buttons[1].textContent = 'Usuń ze strony';
          }
        } else {
          actions.hidden = true;
          if (action === 'remove') preview.replaceChildren();
        }
        message(status, data.message);
      } catch (error) {
        message(status, error.message, true);
      } finally {
        buttons.forEach(button => button.disabled = false);
      }
    }
    buttons.forEach(button => button.addEventListener('click', () => {
      if (button.value === 'remove' && !confirm('Trwale usunąć tę opinię?')) return;
      decide(button.value);
    }));
    decide('preview');
  }
  if (byId('review-preview')) {
    moderation();
    return;
  }

  const toggle = byId('review-toggle');
  const form = byId('review-form');
  const info = byId('reviews-info');
  const more = byId('reviews-more');
  const score = byId('reviews-score');
  let before;
  async function loadReviews() {
    more.disabled = true;
    message(info, 'Wczytuję opinie…');
    try {
      const data = await request(undefined, before);
      const cards = data.reviews.map(card);
      byId('reviews-list').append(...cards);
      if (before && cards.length) {
        cards[0].tabIndex = -1;
        cards[0].focus();
      }
      score.hidden = !data.count;
      if (data.count) {
        const average = data.average.toLocaleString('pl-PL', {minimumFractionDigits: 1, maximumFractionDigits: 1});
        score.replaceChildren(element('span', '★', 'review-stars'), element('strong', average + ' / 5'),
          element('span', 'Liczba opinii: ' + data.count));
      }
      message(info, data.count ? '' : 'Nie ma jeszcze opublikowanych opinii. Dodaj pierwszą!');
      before = data.next;
      more.hidden = !before;
      more.textContent = 'Pokaż więcej opinii';
    } catch (error) {
      message(info, 'Nie udało się wczytać opinii. ' + error.message, true);
      more.textContent = 'Spróbuj ponownie';
      more.hidden = false;
    } finally {
      more.disabled = false;
    }
  }
  more.addEventListener('click', loadReviews);
  function openForm(open) {
    form.hidden = !open;
    toggle.textContent = open ? 'Zamknij formularz' : 'Dodaj opinię';
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      form.scrollIntoView({block:'start'});
      (form.querySelector('input:checked[type=radio]') || form.querySelector('input[type=radio]')).focus({preventScroll:true});
    }
  }
  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    message(status, '');
    openForm(form.hidden);
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = form.querySelector('button');
    if (submit.disabled) return;
    submit.disabled = toggle.disabled = true;
    message(status, 'Wysyłam opinię…');
    try {
      const data = await request(new FormData(form));
      form.reset();
      openForm(false);
      message(status, data.message);
    } catch (error) {
      message(status, error.message, true);
    } finally {
      submit.disabled = toggle.disabled = false;
      status.focus();
    }
  });
  loadReviews();
})();
