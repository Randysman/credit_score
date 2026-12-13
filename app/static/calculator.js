// The balance, interest and payments in each row are in kopecks.
export function loanPayments(sum, months, annualRate) {
    // The form accepts tenths of a percent. Round interest only after multiplication.
    const tenths = Math.round(annualRate * 10);
    const rate = tenths / 12000;
    let balance = sum * 100;
    const monthly = Math.round(rate === 0 ? balance / months : balance * rate / (1 - (1 + rate) ** -months));
    let total = 0;
    const rows = [];
    for (let month = 1; month <= months; month++) {
        const interest = Math.round(balance * tenths / 12000);
        const principal = month === months ? balance : monthly - interest;
        balance -= principal;
        const payment = principal + interest;
        total += payment;
        rows.push({month, payment, principal, interest, balance});
    }
    return {monthly: monthly / 100, total: total / 100, interest: (total - sum * 100) / 100, rows};
}

const rubles = new Intl.NumberFormat('ru-RU', {
    style: 'currency', currency: 'RUB', maximumFractionDigits: 0
});
const decimal = new Intl.NumberFormat('ru-RU', {minimumFractionDigits: 2, maximumFractionDigits: 2});

function showSchedule(loan, sum, rate) {
    const dialog = document.querySelector('#schedule');
    const chart = dialog.querySelector('#repayment-bars');
    const body = dialog.querySelector('tbody');
    const headings = [...dialog.querySelectorAll('th')].map(header => header.textContent);
    dialog.querySelector('#schedule-terms').textContent =
        `${rubles.format(sum)} · ${loan.rows.length} мес. · ${rate.toLocaleString('ru-RU')}% годовых`;
    chart.replaceChildren();
    body.replaceChildren();
    for (const {month, payment, principal, interest, balance} of loan.rows) {
        const row = body.insertRow();
        [month, payment, principal, interest, balance].forEach((value, index) => {
            const cell = row.insertCell();
            cell.dataset.label = headings[index];
            cell.textContent = index === 0 ? value : decimal.format(value / 100);
        });
        const bar = document.createElement('span');
        bar.style.setProperty('--principal', (100 * principal / payment) + '%');
        bar.title = `Месяц ${month} · долг ${decimal.format(principal / 100)} ₽ · проценты ${decimal.format(interest / 100)} ₽`;
        chart.append(bar);
    }
    dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector('.schedule-scroll').scrollTo(0, 0);
}

export function setupCalculator() {
    const form = document.querySelector('#parameters');
    const amount = form.querySelector('#amount');
    const term = form.querySelector('#term');
    const rate = form.querySelector('#rate');
    const error = form.querySelector('#calc-error');
    const schedule = document.querySelector('#show-schedule');
    const principal = () => Number(amount.value.replace(/\s/g, ''));
    const controls = [...form.querySelectorAll('.parameter')].map(group => ({
        input: group.querySelector('.amount input'),
        slider: group.querySelector('[type=range]'),
        presets: group.querySelectorAll('[data-value]')
    }));

    function update() {
        const sum = principal();
        const validSum = /^[\d\s]+$/.test(amount.value) && sum >= 10000 && sum <= 5000000;
        amount.setCustomValidity(validSum ? '' : 'Введите сумму от 10 000 до 5 000 000 ₽');
        const messages = {
            amount: 'Введите сумму от 10 000 до 5 000 000 ₽.',
            term: 'Укажите целое число месяцев от 3 до 84.',
            rate: 'Введите ставку от 0 до 100% с точностью до десятых.'
        };
        let message = '';
        for (const {input, slider, presets} of controls) {
            const value = input === amount ? sum : input.valueAsNumber;
            const valid = input.validity.valid;
            if (!valid && !message) message = messages[input.id];
            input.setAttribute('aria-invalid', !valid);
            input.setAttribute('aria-describedby', 'calc-error');
            slider.value = valid ? value : slider.min;
            const progress = (slider.value - slider.min) / (slider.max - slider.min);
            slider.style.setProperty('--progress', 100 * progress + '%');
            presets.forEach(button => button.setAttribute('aria-pressed', Number(button.dataset.value) === value));
        }
        error.textContent = message;
        error.hidden = !message;
        schedule.disabled = Boolean(message);
        const loan = !message && loanPayments(sum, term.valueAsNumber, rate.valueAsNumber);
        document.querySelector('#payment').textContent = loan ? rubles.format(loan.monthly) : '—';
        document.querySelector('#principal').textContent = loan ? rubles.format(sum) : '—';
        document.querySelector('#interest').textContent = loan ? rubles.format(loan.interest) : '—';
        document.querySelector('#total').textContent = loan ? rubles.format(loan.total) : '—';
        document.querySelector('.breakdown').style.setProperty('--share', loan ? sum / loan.total * 100 + '%' : '0%');
        return loan;
    }

    for (const {input, slider, presets} of controls) {
        const set = value => {
            input.value = input === amount ? Number(value).toLocaleString('ru-RU') : value;
            update();
        };
        input.oninput = update;
        slider.oninput = () => set(slider.value);
        presets.forEach(button => button.onclick = () => set(button.dataset.value));
    }
    amount.onfocus = () => { amount.value = amount.value.replace(/\s/g, ''); };
    amount.onblur = () => {
        if (amount.validity.valid) amount.value = principal().toLocaleString('ru-RU');
    };
    form.onreset = () => queueMicrotask(update);
    form.onsubmit = event => event.preventDefault();
    schedule.onclick = () => {
        const loan = update();
        if (loan) showSchedule(loan, principal(), rate.valueAsNumber);
    };
    update();
}
