"""Offline synthetic comparison. Labels are assigned by authored scenario templates."""
import csv
import hashlib
import json
import pathlib
import platform
import subprocess
import time
from datetime import datetime, timezone

import numpy as np
import sklearn
from scipy.stats import binomtest
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, precision_recall_fscore_support, confusion_matrix
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import make_pipeline, FeatureUnion
from sklearn.svm import LinearSVC

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'reports/evaluation/categorization'
SEED = 42
TEMPLATES = {
    'Food': ['restaurant dinner', 'Swiggy lunch', 'cafe coffee', 'Zomato meal', 'pizza takeaway'],
    'Groceries': ['supermarket vegetables', 'BigBasket rice', 'Blinkit milk', 'groceries fruit', 'pantry staples'],
    'Transport': ['Uber ride', 'metro ticket', 'petrol fuel', 'Ola taxi', 'parking toll'],
    'Healthcare': ['pharmacy tablets', 'hospital visit', 'doctor consultation', 'medical clinic', 'healthcare lab'],
    'Shopping': ['Amazon headphones', 'Flipkart clothes', 'retail shoes', 'shopping jacket', 'Myntra apparel'],
    'Entertainment': ['Netflix subscription', 'Spotify music', 'cinema ticket', 'movie theatre', 'concert streaming'],
    'Utilities': ['electricity bill', 'internet broadband', 'water bill', 'mobile recharge', 'utility gas'],
    'Education': ['school fees', 'college tuition', 'university course', 'education books', 'course fee'],
    'Rent': ['house rent', 'landlord payment', 'house lease', 'apartment rent', 'lease transfer'],
    'EMI': ['loan repayment', 'monthly EMI', 'loan installment', 'vehicle EMI', 'loan deduction'],
    'Other': ['charity donation', 'personal gift', 'cash contribution', 'miscellaneous transfer', 'membership gift'],
}

def write_csv(path, rows):
    if not rows:
        return
    with path.open('w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / 'confusion_matrices').mkdir(exist_ok=True)
    rows = []
    for label, phrases in TEMPLATES.items():
        for phrase_id, phrase in enumerate(phrases):
            for variant in range(12):
                prefix = ['UPI', 'POS', 'CARD', 'PAYMENT'][variant % 4]
                rows.append(dict(description=f'{prefix} {phrase} REF{100000 + variant}', label=label,
                                 merchant_group=f'{label}-{phrase_id}', source='synthetic',
                                 label_method='author assigned scenario template'))
    # Split by template group to prevent variants of the same phrase crossing splits.
    groups = sorted({r['merchant_group'] for r in rows})
    train_groups, test_groups = train_test_split(groups, test_size=.22, random_state=SEED,
                                                stratify=[g.rsplit('-', 1)[0] for g in groups])
    train = [r for r in rows if r['merchant_group'] in train_groups]
    test = [r for r in rows if r['merchant_group'] in test_groups]
    x, y = [r['description'] for r in train], [r['label'] for r in train]
    xt, yt = [r['description'] for r in test], [r['label'] for r in test]
    write_csv(OUT / 'synthetic_dataset.csv', rows)
    word = lambda: TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)
    char = lambda: TfidfVectorizer(analyzer='char', ngram_range=(3, 5), sublinear_tf=True)
    lr = lambda: LogisticRegression(max_iter=1000, random_state=SEED)
    models = {
        'naive_bayes': make_pipeline(CountVectorizer(), MultinomialNB()),
        'logistic': make_pipeline(CountVectorizer(), lr()),
        'linear_svm': make_pipeline(word(), LinearSVC(random_state=SEED)),
        'word_tfidf_lr': make_pipeline(word(), lr()),
        'char_tfidf_lr': make_pipeline(char(), lr()),
        'combined_tfidf_lr': make_pipeline(FeatureUnion([('word', word()), ('char', char())]), lr()),
    }
    raw = subprocess.run(['node', str(ROOT / 'backend/scripts/benchmark-categorization-rules.js')],
                         input=json.dumps(test), text=True, capture_output=True, check=True)
    predictions = {'rules': json.loads(raw.stdout)}
    timing = {'rules': (0, 0)}
    for name, model in models.items():
        start = time.perf_counter()
        model.fit(x, y)
        fitted = time.perf_counter()
        predictions[name] = model.predict(xt)
        timing[name] = (fitted - start, (time.perf_counter() - fitted) * 1000 / len(xt))
    # Rule fallback only for Other, preserving existing rule decisions.
    predictions['hybrid'] = [ml if rule == 'Other' else rule for rule, ml in
                             zip(predictions['rules'], predictions['word_tfidf_lr'])]
    timing['hybrid'] = (0, 0)
    labels = sorted(TEMPLATES)
    summary, per_class = [], []
    for name, pred in predictions.items():
        p, r, f, support = precision_recall_fscore_support(yt, pred, labels=labels, zero_division=0)
        summary.append(dict(model=name, accuracy=accuracy_score(yt, pred), macro_precision=p.mean(),
                            macro_recall=r.mean(), macro_f1=f.mean(), weighted_f1=np.average(f, weights=support),
                            training_seconds=timing[name][0], batch_ms_per_example=timing[name][1]))
        per_class.extend(dict(model=name, category=l, precision=p[i], recall=r[i], f1=f[i], support=support[i])
                         for i, l in enumerate(labels))
        write_csv(OUT / 'confusion_matrices' / f'{name}.csv',
                  [dict(actual=l, **dict(zip(labels, row))) for l, row in zip(labels, confusion_matrix(yt, pred, labels=labels))])
    write_csv(OUT / 'model_comparison.csv', summary)
    write_csv(OUT / 'per_category_metrics.csv', per_class)
    manifest = dict(seed=SEED, dataset='synthetic_dataset.csv', sha256=hashlib.sha256((OUT / 'synthetic_dataset.csv').read_bytes()).hexdigest(),
                    train_groups=train_groups, test_groups=test_groups, train_count=len(train), test_count=len(test),
                    split='stratified by label, grouped by authored phrase', sklearn=sklearn.__version__,
                    python=platform.python_version(), platform=platform.platform(),
                    date=datetime.now(timezone.utc).isoformat(),
                    limitation='Synthetic template variants are correlated. Timing for rules and hybrid not measured.')
    (OUT / 'manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
    print(json.dumps(summary, indent=2, default=float))

if __name__ == '__main__':
    main()
