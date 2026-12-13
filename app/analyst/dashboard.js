const find = selector => document.querySelector(selector);
const registry = location.pathname === '/dashboard/applications';
const current = find(registry ? 'nav a:last-child' : 'nav a:first-child');
current.setAttribute('aria-current', 'page');
document.title = find('h1').textContent = current.textContent;
find('#subtitle').textContent = registry
    ? 'Анкеты и результаты предварительной проверки'
    : 'Сводка за всё время · все типы анкет';
find('.metrics').hidden = registry;
find('.charts').hidden = registry;
find('.quality').hidden = registry;
find('.records').hidden = !registry;
find('#search').hidden = !registry;
const percent = new Intl.NumberFormat('ru-RU', {
    style: 'percent', minimumFractionDigits: 1, maximumFractionDigits: 1
});
const precise = new Intl.NumberFormat('ru-RU', {style: 'percent', maximumFractionDigits: 6});
const date = new Intl.DateTimeFormat('ru-RU', {dateStyle: 'short', timeStyle: 'short'});
const pageSize = 10;
let applications = [];
let selection = [];
let page = 0;

const groups = {
    age: [
        ['18–29 лет', row => row.age < 30],
        ['30–44 года', row => row.age >= 30 && row.age < 45],
        ['45–59 лет', row => row.age >= 45 && row.age < 60],
        ['60+ лет', row => row.age >= 60]
    ],
    type: [
        ['Короткая', row => row.type === 'quick'],
        ['Полная', row => row.type === 'full']
    ],
    debt: [
        ['До 30%', row => row.debt_ratio != null && row.debt_ratio < .3],
        ['30–50%', row => row.debt_ratio >= .3 && row.debt_ratio < .5],
        ['50% и выше', row => row.debt_ratio >= .5],
        ['Нет данных', row => row.debt_ratio == null]
    ]
};

async function loadDashboard() {
    const message = find('#message');
    find('#refresh').disabled = true;
    message.hidden = false;
    message.textContent = 'Загружаем данные…';
    try {
        const response = await fetch('/analytics', {cache: 'no-store', signal: AbortSignal.timeout(30000)});
        if (!response.ok) throw new Error();
        const data = await response.json();
        applications = data.applications;
        find('#total').textContent = data.total.toLocaleString('ru-RU');
        find('#quick').textContent = `Коротких анкет — ${data.quick.toLocaleString('ru-RU')}`;
        for (const level of ['high', 'low']) {
            const count = data[level + '_risk'];
            find('#' + level).textContent = count.toLocaleString('ru-RU');
            find('#' + level + '-share').textContent = data.total
                ? percent.format(count / data.total) + ' от всех оценок' : '—';
        }
        find('#average').textContent = data.total ? percent.format(data.average_probability) : '—';
        filterApplications();
        find('#updated').textContent = 'Обновлено в ' + new Date().toLocaleTimeString('ru-RU');
        message.hidden = true;
        find('#content').hidden = false;
    } catch {
        find('#updated').textContent = '';
        find('#content').hidden = true;
        message.textContent = 'Не удалось загрузить аналитику. Проверьте доступ и нажмите «Обновить».';
    } finally {
        find('#refresh').disabled = false;
    }
}

const filters = [find('#type'), find('#level')];
const query = new URLSearchParams(location.search);
for (const select of filters) {
    const value = query.get(select.id);
    if (value && [...select.options].some(option => option.value === value)) select.value = value;
}

const lookup = find('#lookup');
const band = find('#band');
const range = query.get('band');
let bucket = registry && /^[0-9]$/.test(range) ? Number(range) : null;

function probabilityBucket(row) {
    return Math.min(9, Math.floor(row.probability * 10));
}

function interval(index) {
    return index === 9 ? '90–100% включительно' : 'от ' + index * 10 + '% до ' + (index + 1) * 10 + '% (не включая)';
}

function syncLinks() {
    const params = new URLSearchParams();
    for (const select of filters) {
        if (select.value) params.set(select.id, select.value);
    }
    const suffix = params.size ? '?' + params : '';
    document.querySelectorAll('nav a, #open-registry').forEach(link => {
        link.href = link.pathname + suffix;
    });
    if (bucket !== null) params.set('band', bucket);
    history.replaceState(null, '', location.pathname + (params.size ? '?' + params : ''));
}

function filterApplications() {
    syncLinks();
    const type = find('#type').value;
    const level = find('#level').value;
    const id = registry ? lookup.value.trim() : '';
    band.hidden = bucket === null;
    if (!band.hidden) {
        band.textContent = 'Прогноз ' + interval(bucket) + ' ×';
        band.setAttribute('aria-label', 'Убрать фильтр по прогнозу ' + interval(bucket));
    }
    find('#clear').hidden = !type && !level && !id && bucket === null;
    selection = applications.filter(row =>
        (!type || row.type === type) && (!level || row.risk_class === level) &&
        (!id || String(row.id) === id) && (bucket === null || probabilityBucket(row) === bucket)
    );
    find('#sample').textContent = `Выбрано ${selection.length} из ${applications.length} · максимум 100 последних расчётов`;
    find('#selection').hidden = !selection.length;
    find('#empty').hidden = Boolean(selection.length);
    find('#empty').textContent = applications.length
        ? 'Среди последних расчётов совпадений нет. Проверьте фильтры.'
        : 'Здесь появятся данные после первого расчёта.';
    if (!selection.length) return;
    const missing = selection.filter(row =>
        [row.monthly_income, row.debt_ratio, row.revolving_utilization].some(value => value == null)
    ).length;
    const size = selection.length;
    const high = selection.filter(row => row.risk_class === 'high').length;
    const mean = selection.reduce((sum, row) => sum + row.probability, 0) / size;
    find('#size').textContent = size;
    find('#mean').textContent = percent.format(mean);
    find('#elevated').textContent = high + ' · ' + percent.format(high / size);
    find('#complete').textContent = (size - missing) + ' · ' + percent.format(1 - missing / size);
    if (registry) {
        sortApplications();
        return;
    }
    find('.coverage i').style.width = 100 * (1 - missing / size) + '%';
    find('#missing').textContent = `Пропуски в доходе, нагрузке или использовании лимита — ${missing} из ${selection.length} (${percent.format(missing / selection.length)}).`;
    renderHistogram();
    renderGroups();
}

function element(tag, text) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    return node;
}

function renderHistogram() {
    const counts = Array(10).fill(0);
    selection.forEach(row => counts[probabilityBucket(row)]++);
    const max = Math.max(...counts);
    const columns = counts.map((count, i) => {
        const column = element(count ? 'a' : 'div');
        column.title = `Прогноз ${interval(i)} · заявок — ${count}`;
        if (count) {
            const url = new URL(find('#open-registry').href);
            url.searchParams.set('band', i);
            column.href = url.href;
        } else {
            column.setAttribute('role', 'img');
        }
        column.setAttribute('aria-label', column.title + (count ? '. Открыть в реестре' : ''));
        const bar = element('i');
        bar.style.height = (100 * count / max) + '%';
        column.append(element('b', count), bar);
        return column;
    });
    find('#histogram').replaceChildren(...columns);
}

function renderGroups() {
    const buckets = groups[find('#segment').value].map(([label, matches]) => {
        const rows = selection.filter(matches);
        const mean = rows.reduce((sum, row) => sum + row.probability, 0) / (rows.length || 1);
        const group = element('div');
        const track = element('div');
        const bar = element('i');
        bar.style.width = (mean * 100) + '%';
        track.append(bar);
        group.append(element('span', label), track, element('b', rows.length ? percent.format(mean) : '—'),
            element('small', `n = ${rows.length}`));
        return group;
    });
    find('#groups').replaceChildren(...buckets);
}

function sortApplications() {
    const order = find('#sort').value;
    if (order === 'date') {
        selection.sort((a, b) => applications.indexOf(a) - applications.indexOf(b));
    } else {
        const direction = order === 'desc' ? -1 : 1;
        selection.sort((a, b) => direction * (a.probability - b.probability));
    }
    page = 0;
    renderTable();
}

function recordValues(row) {
    const created = new Date(row.created_at);
    const format = row.probability !== row.threshold && percent.format(row.probability) === percent.format(row.threshold)
        ? precise : percent;
    return {
        time: row.created_at && Number.isFinite(created.getTime()) ? date.format(created) : '—',
        type: row.type === 'quick' ? 'Короткая' : 'Полная',
        age: row.age,
        income: row.monthly_income == null ? '—' : row.monthly_income.toLocaleString('ru-RU') + ' ₽',
        debt: row.debt_ratio == null ? '—' : percent.format(row.debt_ratio),
        utilization: row.revolving_utilization == null ? '—' : percent.format(row.revolving_utilization),
        probability: format.format(row.probability),
        threshold: format.format(row.threshold)
    };
}

function openRecord(row, values) {
    const high = row.risk_class === 'high';
    find('#record-title').textContent = 'Заявка № ' + row.id;
    find('#record-meta').textContent = values.type + ' анкета · ' + values.time;
    find('#forecast').textContent = precise.format(row.probability);
    find('#limit').textContent = precise.format(row.threshold);
    const diff = (row.probability - row.threshold) * 100;
    const distance = Math.abs(diff) < .01 ? 'менее чем на 0,01' :
        'на ' + Math.abs(diff).toLocaleString('ru-RU', {maximumFractionDigits: 2});
    const comparison = diff === 0 ? 'Ровно на пороге' :
        (diff < 0 ? 'Ниже' : 'Выше') + ' порога ' + distance + ' п. п.';
    find('#difference').textContent = comparison + ' · ' + (high ? 'повышенный риск' : 'низкий риск');
    find('.comparison').classList.toggle('high', high);
    find('#record-fields').replaceChildren(...[
        ['Возраст', values.age], ['Доход в месяц', values.income],
        ['Долговая нагрузка', values.debt], ['Использовано лимита', values.utilization]
    ].map(([label, value]) => {
        const pair = element('div');
        pair.append(element('dt', label), element('dd', value));
        return pair;
    }));
    find('#interpretation').textContent = row.type === 'quick'
        ? 'По короткой анкете клиент получает просьбу дополнить данные. Решение по кредиту ещё не принято.'
        : high ? 'Предварительное одобрение не получено.'
            : 'Заявка предварительно одобрена. Сведений о выдаче кредита нет.';
    find('#record').showModal();
}

function renderTable() {
    const start = page * pageSize;
    const rows = selection.slice(start, start + pageSize).map(row => {
        const tr = element('tr');
        const values = recordValues(row);
        const button = element('button', row.id);
        button.setAttribute('aria-label', 'Открыть заявку № ' + row.id);
        button.onclick = () => openRecord(row, values);
        const number = element('td');
        number.append(button);
        tr.append(number);
        const {time, type, age, income, debt, utilization, probability, threshold} = values;
        for (const value of [time, type, age, income, debt, utilization, probability, threshold]) {
            tr.append(element('td', value));
        }
        const high = row.risk_class === 'high';
        const badge = element('span', high ? 'Повышенный' : 'Низкий');
        badge.className = high ? 'badge high' : 'badge';
        const td = element('td');
        td.append(badge);
        tr.append(td);
        return tr;
    });
    find('tbody').replaceChildren(...rows);
    find('.scroll').scrollTop = 0;
    find('#prev').disabled = page === 0;
    find('#next').disabled = start + pageSize >= selection.length;
    find('#page').textContent = `${start + 1}–${start + rows.length} из ${selection.length}`;
}

lookup.oninput = filterApplications;
band.onclick = () => {
    bucket = null;
    filterApplications();
    lookup.focus();
};
find('#clear').onclick = () => {
    bucket = null;
    lookup.value = '';
    filters.forEach(select => select.value = '');
    filterApplications();
    find('#type').focus();
};
find('#refresh').onclick = loadDashboard;
find('#type').onchange = find('#level').onchange = filterApplications;
find('#segment').onchange = renderGroups;
find('#sort').onchange = sortApplications;
find('#prev').onclick = () => { page--; renderTable(); };
find('#next').onclick = () => { page++; renderTable(); };
loadDashboard();
