import {loanPayments, setupCalculator} from './calculator.js';

const find = selector => document.querySelector(selector);
setupCalculator();

const menu = find('#menu');

function toggleMenu(open) {
    menu.setAttribute('aria-expanded', open);
    menu.querySelector('use').setAttribute(
        'href',
        '/static/icons.svg#' + (open ? 'close' : 'menu')
    );
}

menu.onclick = () => toggleMenu(
    menu.getAttribute('aria-expanded') !== 'true'
);

document.addEventListener('click', event => {
    if (
        menu.getAttribute('aria-expanded') === 'true'
        && !menu.contains(event.target)
    ) {
        toggleMenu(false);
    }
});

document.addEventListener('keydown', event => {
    if (
        event.key === 'Escape'
        && menu.getAttribute('aria-expanded') === 'true'
    ) {
        toggleMenu(false);
        menu.focus();
    }
});

find('header').onfocusout = event => {
    if (
        menu.getAttribute('aria-expanded') === 'true'
        && !event.currentTarget.contains(event.relatedTarget)
    ) {
        toggleMenu(false);
    }
};

const dialog = find('#application-dialog');
const closeForm = dialog.querySelector('.close');
const form = find('#application');
const profile = find('#profile');
const historyFields = find('#history');
const review = find('#review');
const outcome = find('#outcome');
const back = find('#back');
const next = form.querySelector('[type=submit]');
const error = find('#error');
const steps = [profile, historyFields, review];
const inputs = [...form.querySelectorAll('input[name]')];
const submitLabel = 'Узнать решение';

const ratios = [
    'DebtRatio',
    'RevolvingUtilizationOfUnsecuredLines'
];

let current = profile;
let busy = false;
let editing = false;
let loanParameters = null;

const parameters = find('#parameters');
const reviewLoan = find('#review-loan') || createLoanSummary();

function createLoanSummary() {
    const heading = document.createElement('div');
    heading.className = 'review-head';

    const title = document.createElement('h3');
    title.textContent = 'Параметры кредита';

    heading.append(title);

    const summary = document.createElement('p');
    summary.id = 'review-loan';

    review.prepend(heading, summary);

    return summary;
}

function getLoanParameters() {
    return {
        amount: Number(
            find('#amount').value.replace(/\s/g, '')
        ),
        term_months: find('#term').valueAsNumber,
        annual_rate: find('#rate').valueAsNumber
    };
}

function showLoanSummary() {
    const {
        amount,
        term_months: months,
        annual_rate: rate
    } = loanParameters;

    const {monthly} = loanPayments(
        amount,
        months,
        rate
    );

    const payment = monthly.toLocaleString('ru-RU', {
        style: 'currency',
        currency: 'RUB'
    });

    reviewLoan.textContent =
        `${amount.toLocaleString('ru-RU')} ₽ · ` +
        `${months} мес. · ` +
        `${rate.toLocaleString('ru-RU')}% годовых. ` +
        `Ежемесячный платёж — ${payment}.`;
}

historyFields.querySelectorAll('.counter-row').forEach(row => {
    const input = row.querySelector('input');

    const counter = document.createElement('div');
    counter.className = 'counter';

    const button = (text, action, change) => {
        const control = document.createElement('button');

        control.type = 'button';
        control.textContent = text;

        control.setAttribute(
            'aria-label',
            action + ' — ' + input.labels[0].textContent
        );

        control.onclick = () => {
            if (input.value === '') {
                input.value = '0';
            }

            change();

            input.dispatchEvent(
                new Event('input', {bubbles: true})
            );
        };

        return control;
    };

    const minus = button(
        '−',
        'Уменьшить',
        () => input.stepDown()
    );

    const plus = button(
        '+',
        'Увеличить',
        () => input.stepUp()
    );

    counter.append(minus, input, plus);
    row.append(counter);
});

find('#no-late').onclick = () => {
    historyFields
        .querySelectorAll('input[id^="late-"]')
        .forEach(input => input.value = '0');
};

function showReview() {
    showLoanSummary();

    find('#review-profile').replaceChildren();
    find('#review-history').replaceChildren();

    for (const input of inputs) {
        const list = input.closest('fieldset') === profile
            ? find('#review-profile')
            : find('#review-history');

        const row = document.createElement('div');
        const title = document.createElement('dt');
        const value = document.createElement('dd');

        title.textContent = input.labels[0].textContent.trim();

        value.textContent = input.value === ''
            ? '—'
            : input.valueAsNumber.toLocaleString('ru-RU', {
                maximumFractionDigits: 10
            });

        row.append(title, value);
        list.append(row);
    }
}

review.querySelectorAll('[data-edit]').forEach(button => {
    button.onclick = () => {
        editing = true;

        showStep(
            button.dataset.edit === 'profile'
                ? profile
                : historyFields
        );
    };
});

function showStep(target, resultTitle) {
    const done = target === outcome;

    const step = done
        ? steps.length
        : steps.indexOf(target) + 1;

    form.classList.toggle(
        'backwards',
        !done && steps.indexOf(target) < steps.indexOf(current)
    );

    current = target;

    if (current === review) {
        editing = false;
    }

    error.hidden = true;

    for (const section of steps) {
        section.disabled = section.hidden = section !== target;
    }

    outcome.hidden = !done;

    find('#step').textContent = done
        ? 'Результат'
        : `Шаг ${step} из ${steps.length}`;

    find('.progress').style.setProperty(
        '--fraction',
        step / steps.length
    );

    find('#title').textContent = {
        profile: 'Финансовое положение',
        history: 'Кредитная история',
        review: 'Проверьте данные',
        outcome: resultTitle
    }[target.id];

    if (target === historyFields) {
        find('#title').setAttribute(
            'aria-describedby',
            'demo-note'
        );
    } else {
        find('#title').removeAttribute('aria-describedby');
    }

    back.hidden = target === profile;

    back.textContent = done
        ? 'Новая анкета'
        : 'Назад';

    next.textContent = done
        ? 'Готово'
        : target === review
            ? submitLabel
            : editing
                ? 'К проверке данных'
                : 'Продолжить';

    if (target === review) {
        showReview();
    }

    dialog.scrollTop = 0;

    find('#title').focus({
        preventScroll: true
    });
}

function restart() {
    form.reset();
    editing = false;
    showStep(profile);
}

document.querySelectorAll('[data-start]').forEach(button => {
    button.onclick = () => {
        if (!parameters.reportValidity()) {
            return;
        }

        loanParameters = getLoanParameters();

        dialog.showModal();
        restart();
    };
});


closeForm.onclick = () => dialog.close();


dialog.oncancel = event => {
    if (busy) {
        event.preventDefault();
    }
};


dialog.onclose = () => {
    if (dialog.open) {
        return;
    }

    loanParameters = null;
    reviewLoan.textContent = '';

    form.reset();

    review.querySelectorAll('dl').forEach(list => {
        list.replaceChildren();
    });
};


back.onclick = () => {
    editing = false;

    if (current === outcome) {
        restart();
    } else {
        showStep(
            current === review
                ? historyFields
                : profile
        );
    }
};

const results = {
    preapproved: {
        title: 'Заявка предварительно одобрена',
        icon: 'shield',
        description:
            'Анкета прошла предварительную проверку. ' +
            'Для подтверждения суммы и условий потребуется ' +
            'отдельное решение банка.'
    },

    not_preapproved: {
        title: 'Предварительное одобрение не получено',
        icon: 'info',
        description:
            'По указанным данным заявка не прошла ' +
            'предварительную проверку. Окончательное решение ' +
            'принимает банк после рассмотрения заявки.'
    }
};

function showOutcome(data) {
    if (!Object.hasOwn(results, data.status)) {
        throw new Error('Unexpected application status');
    }

    const result = results[data.status];

    outcome.dataset.status = data.status;

    find('#outcome use').setAttribute(
        'href',
        '/static/icons.svg#' + result.icon
    );

    find('#description').textContent = result.description;

    showStep(outcome, result.title);
}

form.onsubmit = async event => {
    event.preventDefault();

    if (busy) {
        return;
    }

    if (current === outcome) {
        return dialog.close();
    }

    if (current !== review) {
        return showStep(
            current === profile && !editing
                ? historyFields
                : review
        );
    }

    const payload = {
        loan: loanParameters
    };

    for (const input of inputs) {
        payload[input.name] = input.valueAsNumber / (
            ratios.includes(input.name) ? 100 : 1
        );
    }

    busy = true;
    next.disabled = true;
    back.disabled = true;
    closeForm.disabled = true;
    review.disabled = true;

    next.textContent = 'Проверяем…';
    error.hidden = true;

    try {
        const response = await fetch('/predict', {
            method: 'POST',

            headers: {
                'Content-Type': 'application/json'
            },

            body: JSON.stringify(payload),

            signal: AbortSignal.timeout(30000)
        });

        if (response.ok) {
            const data = await response.json();

            showOutcome(data);

        } else {
            const details = response.status === 422
                ? (await response.json()).detail
                : null;

            const field = Array.isArray(details) && inputs.find(
                input => details.some(
                    item => item.loc?.at(-1) === input.name
                )
            );

            const loanError = Array.isArray(details)
                && details.some(
                    item => item.loc?.includes('loan')
                );

            if (loanError) {
                error.textContent =
                    'Закройте анкету и проверьте сумму, ' +
                    'срок и ставку в калькуляторе.';

            } else if (field) {
                editing = true;

                showStep(field.closest('fieldset'));

                field.focus();

                error.textContent =
                    'Проверьте поле «' +
                    field.labels[0].textContent.trim() +
                    '».';

            } else {
                error.textContent = response.status === 422
                    ? 'Проверьте введённые значения перед отправкой.'
                    : 'Сервис временно недоступен. Данные в анкете сохранены до закрытия окна.';
            }

            error.hidden = false;
        }

    } catch {
        error.textContent =
            'Не удалось получить ответ. ' +
            'Проверьте соединение и повторите расчёт.';

        error.hidden = false;

    } finally {
        busy = false;
        next.disabled = false;
        back.disabled = false;
        closeForm.disabled = false;

        if (current === review) {
            review.disabled = false;
            next.textContent = submitLabel;
        }
    }
};