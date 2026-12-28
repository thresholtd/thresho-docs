class DocsXray extends HTMLElement {
  connectedCallback() {
    const show = event => {
      const part = event.target.closest?.('[data-part]')?.dataset.part;
      if (part) this.showPart(part);
    };
    for (const type of ['pointerover', 'focusin', 'click']) this.addEventListener(type, show);
    this.addEventListener('click', event => {
      const look = event.target.closest?.('[data-pick]')?.dataset.pick;
      if (look) this.showLook(look);
    });
  }

  showPart(part) {
    if (this.dataset.part === part) return;
    this.dataset.part = part;
    for (const button of this.querySelectorAll('.xray__page button')) {
      button.setAttribute('aria-pressed', String(button.dataset.part === part));
    }
    for (const line of this.querySelectorAll('.xray__line')) line.classList.toggle('is-on', line.dataset.part === part);
    for (const note of this.querySelectorAll('.xray__notes p')) note.hidden = note.dataset.part !== part;
  }

  showLook(look) {
    if (this.dataset.look === look) return;
    this.dataset.look = look;
    for (const button of this.querySelectorAll('[data-pick]')) {
      button.setAttribute('aria-pressed', String(button.dataset.pick === look));
    }
    for (const image of this.querySelectorAll('[data-look-image]')) {
      const on = image.dataset.lookImage === look;
      image.classList.toggle('is-on', on);
      if (on) image.removeAttribute('aria-hidden');
      else image.setAttribute('aria-hidden', 'true');
    }
    for (const button of this.querySelectorAll('[data-places]')) {
      button.style.cssText = JSON.parse(button.dataset.places)[look];
    }
  }
}

customElements.define('docs-xray', DocsXray);
