import {setupCalculator} from './calculator.js';

const find = selector => document.querySelector(selector);
setupCalculator();

const menu = find('#menu');
function toggleMenu(open) {
    menu.setAttribute('aria-expanded', open);
    menu.querySelector('use').setAttribute('href', '/static/icons.svg#' + (open ? 'close' : 'menu'));
}
menu.onclick = () => toggleMenu(menu.getAttribute('aria-expanded') !== 'true');
document.addEventListener('click', event => {
    if (menu.getAttribute('aria-expanded') === 'true' && !menu.contains(event.target)) toggleMenu(false);
});
document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
        toggleMenu(false);
        menu.focus();
    }
});
find('header').onfocusout = event => {
    if (menu.getAttribute('aria-expanded') === 'true' && !event.currentTarget.contains(event.relatedTarget)) toggleMenu(false);
};

const dialog = find('#application-dialog');
const closeForm = dialog.querySelector('.close');
const form = find('#application');
const profile = find('#profile');
const dependents = find('#dependents');
const historyFields = find('#history');
const review = find('#review');
const outcome = find('#outcome');
const back = find('#back');
const next = form.querySelector('[type=submit]');
const error = find('#error');
const modes = form.querySelectorAll('[data-mode]');
const ratios = ['DebtRatio', 'RevolvingUtilizationOfUnsecuredLines'];
let full = true;
let current = profile;
let busy = false;
let editing = false;

function chooseMode(complete) {
    if (complete !== full) editing = false;
    full = complete;
    modes.forEach(button => button.setAttribute('aria-pressed', (button.dataset.mode === 'full') === full));
    dependents.hidden = !full;
    dependents.querySelector('input').disabled = !full;
    profile.querySelectorAll('input').forEach(input => input.required = full || input.name === 'age');
    find('#requirements').textContent = full
        ? 'Заполните все поля. На следующем шаге укажите сведения о кредитах и просрочках.'
        : 'Обязателен только возраст. Неизвестные значения можно пропустить. Для решения понадобится полная анкета.';
}

historyFields.querySelectorAll('.counter-row').forEach(row => {
    const input = row.querySelector('input');
    const counter = document.createElement('div');
    counter.className = 'counter';
    const button = (text, action, change) => {
        const control = document.createElement('button');
        control.type = 'button';
        control.textContent = text;
        control.setAttribute('aria-label', action + ' — ' + input.labels[0].textContent);
        control.onclick = () => {
            if (input.value === '') input.value = '0';
            change();
            input.dispatchEvent(new Event('input', {bubbles: true}));
        };
        return control;
    };
    const minus = button('−', 'Уменьшить', () => input.stepDown());
    const plus = button('+', 'Увеличить', () => input.stepUp());
    counter.append(minus, input, plus);
    row.append(counter);
});

find('#no-late').onclick = () => {
    historyFields.querySelectorAll('input[id^="late-"]').forEach(input => input.value = '0');
};

function selectedInputs() {
    const fields = full ? [profile, historyFields] : [profile];
    return fields.flatMap(section => [...section.querySelectorAll('input')]).filter(input => !input.disabled);
}

function showReview() {
    find('#history-summary').hidden = !full;
    find('#review-profile').replaceChildren();
    find('#review-history').replaceChildren();
    for (const input of selectedInputs()) {
        const list = input.closest('fieldset') === profile ? find('#review-profile') : find('#review-history');
        const row = document.createElement('div');
        const title = document.createElement('dt');
        const value = document.createElement('dd');
        title.textContent = input.labels[0].textContent.trim();
        value.textContent = input.value === '' ? '—' : input.valueAsNumber.toLocaleString('ru-RU', {
            maximumFractionDigits: 10
        });
        row.append(title, value);
        list.append(row);
    }
}

review.querySelectorAll('[data-edit]').forEach(button => {
    button.onclick = () => {
        editing = true;
        showStep(button.dataset.edit === 'profile' ? profile : historyFields);
    };
});

function submitLabel() {
    return full ? 'Узнать решение' : 'Проверить анкету';
}

function showStep(target, resultTitle) {
    const steps = full ? [profile, historyFields, review] : [profile, review];
    const done = target === outcome;
    const step = done ? steps.length : steps.indexOf(target) + 1;
    form.classList.toggle('backwards', !done && steps.indexOf(target) < steps.indexOf(current));
    current = target;
    if (current === review) editing = false;
    error.hidden = true;
    for (const section of [profile, historyFields, review]) {
        section.disabled = section.hidden = section !== target;
    }
    outcome.hidden = !done;
    find('#step').textContent = done ? 'Результат' : `Шаг ${step} из ${steps.length}`;
    find('.progress').style.setProperty('--fraction', step / steps.length);
    find('#title').textContent = {
        profile: 'Финансовое положение', history: 'Кредитная история',
        review: 'Проверьте данные', outcome: resultTitle
    }[target.id];
    if (target === historyFields) find('#title').setAttribute('aria-describedby', 'demo-note');
    else find('#title').removeAttribute('aria-describedby');
    back.hidden = target === profile || (done && !full);
    back.textContent = done ? 'Новая анкета' : 'Назад';
    next.textContent = done ? (full ? 'Готово' : 'Дополнить анкету')
        : target === review ? submitLabel() : editing ? 'К проверке данных' : 'Продолжить';
    if (target === review) showReview();
    dialog.scrollTop = 0;
    find('#title').focus({preventScroll: true});
}

function restart() {
    form.reset();
    editing = false;
    chooseMode(true);
    showStep(profile);
}

document.querySelectorAll('[data-start]').forEach(button => {
    button.onclick = () => {
        if (button.closest('.summary') && !find('#parameters').reportValidity()) return;
        dialog.showModal();
        restart();
    };
});
closeForm.onclick = () => dialog.close();
dialog.oncancel = event => { if (busy) event.preventDefault(); };
dialog.onclose = () => {
    form.reset();
    review.querySelectorAll('dl').forEach(list => list.replaceChildren());
};
modes.forEach(button => {
    button.onclick = () => {
        if (button.getAttribute('aria-pressed') === 'true') return;
        chooseMode(button.dataset.mode === 'full');
        showStep(profile);
    };
});
back.onclick = () => {
    editing = false;
    if (current === outcome) restart();
    else showStep(current === review && full ? historyFields : profile);
};

const results = {
    preapproved: {
        title: 'Заявка предварительно одобрена',
        icon: 'shield',
        description: 'Анкета прошла предварительную проверку. Для подтверждения суммы и условий потребуется отдельное решение банка.'
    },
    not_preapproved: {
        title: 'Предварительное одобрение не получено',
        icon: 'info',
        description: 'По указанным данным заявка не прошла предварительную проверку. Окончательное решение принимает банк после рассмотрения заявки.'
    },
    needs_full_application: {
        title: 'Нужна полная анкета',
        icon: 'file',
        description: 'Для предварительного решения заполните оставшиеся поля. Уже введённые данные перенесены в полную анкету.'
    }
};

function showOutcome(data) {
    if (!Object.hasOwn(results, data.status) || full === (data.status === 'needs_full_application')) {
        throw new Error('Unexpected application status');
    }
    const result = results[data.status];
    outcome.dataset.status = data.status;
    find('#outcome use').setAttribute('href', '/static/icons.svg#' + result.icon);
    find('#description').textContent = result.description;
    showStep(outcome, result.title);
}

form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    if (current === outcome) {
        if (full) return dialog.close();
        chooseMode(true);
        return showStep(profile);
    }
    if (current !== review) return showStep(current === profile && full && !editing ? historyFields : review);

    const payload = {};
    for (const input of selectedInputs()) {
        if (input.value !== '') {
            payload[input.name] = input.valueAsNumber / (ratios.includes(input.name) ? 100 : 1);
        }
    }

    busy = next.disabled = back.disabled = closeForm.disabled = review.disabled = true;
    next.textContent = 'Проверяем…';
    error.hidden = true;
    try {
        const response = await fetch(full ? '/predict' : '/predict/quick', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(30000)
        });
        if (response.ok) {
            showOutcome(await response.json());
        } else {
            const details = response.status === 422 ? (await response.json()).detail : null;
            const field = Array.isArray(details) && selectedInputs().find(input =>
                details.some(item => item.loc?.at(-1) === input.name));
            if (field) {
                editing = true;
                showStep(field.closest('fieldset'));
                field.focus();
                error.textContent = 'Проверьте поле «' + field.labels[0].textContent.trim() + '».';
            } else {
                error.textContent = response.status === 422
                    ? 'Проверьте введённые значения перед отправкой.'
                    : 'Сервис временно недоступен. Данные в анкете сохранены до закрытия окна.';
            }
            error.hidden = false;
        }
    } catch {
        error.textContent = 'Не удалось получить ответ. Проверьте соединение и повторите расчёт.';
        error.hidden = false;
    } finally {
        busy = next.disabled = back.disabled = closeForm.disabled = false;
        if (current === review) {
            review.disabled = false;
            next.textContent = submitLabel();
        }
    }
};
