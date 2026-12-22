"""Reproduce grouped synthetic categorisation experiments in a new run directory."""
import argparse
import csv
import hashlib
import json
import pathlib
import sys
import time

import numpy as np
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support
from sklearn.model_selection import train_test_split
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import FeatureUnion, make_pipeline
from sklearn.svm import LinearSVC
import subprocess

from evaluate_models import TEMPLATES, ROOT


def write_csv(path, rows):
    with path.open('w', encoding='utf-8', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    out = pathlib.Path(args.output).resolve()
    out.mkdir(parents=True, exist_ok=False)
    (out / 'confusion_matrices').mkdir()
    rows = [
        dict(description=f'{["UPI", "POS", "CARD", "PAYMENT"][v % 4]} {phrase} REF{100000 + v}',
             label=label, group=f'{label}-{i}')
        for label, phrases in TEMPLATES.items() for i, phrase in enumerate(phrases) for v in range(12)
    ]
    groups = sorted({r['group'] for r in rows})
    labels = sorted(TEMPLATES)
    write_csv(out / 'synthetic_dataset.csv', rows)
    word = lambda: TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True)
    char = lambda: TfidfVectorizer(analyzer='char', ngram_range=(3, 5), sublinear_tf=True)
    lr = lambda seed: LogisticRegression(max_iter=1000, random_state=seed)
    summary, per_class, variation, matrix = [], [], [], []
    for seed in [42, 7, 19, 73, 101]:
        train_groups, test_groups = train_test_split(groups, test_size=.22, random_state=seed,
            stratify=[g.rsplit('-', 1)[0] for g in groups])
        assert not set(train_groups).intersection(test_groups)
        train = [r for r in rows if r['group'] in train_groups]
        test = [r for r in rows if r['group'] in test_groups]
        x, y = [r['description'] for r in train], [r['label'] for r in train]
        xt, yt = [r['description'] for r in test], [r['label'] for r in test]
        assert not set(x).intersection(xt)
        models = {
            'naive_bayes': make_pipeline(CountVectorizer(), MultinomialNB()),
            'logistic': make_pipeline(CountVectorizer(), lr(seed)),
            'linear_svm': make_pipeline(word(), LinearSVC(random_state=seed)),
            'word_tfidf_lr': make_pipeline(word(), lr(seed)),
            'char_tfidf_lr': make_pipeline(char(), lr(seed)),
            'combined_tfidf_lr': make_pipeline(FeatureUnion([('word', word()), ('char', char())]), lr(seed)),
        }
        start = time.perf_counter()
        proc = subprocess.run(['node', str(ROOT / 'backend/scripts/benchmark-categorization-rules.js')],
            input=json.dumps(test), text=True, capture_output=True, check=True)
        predictions = {'rules': json.loads(proc.stdout)}
        timing = {'rules': (None, (time.perf_counter() - start) * 1000 / len(test))}
        for name, model in models.items():
            start = time.perf_counter()
            model.fit(x, y)
            fitted = time.perf_counter()
            predictions[name] = model.predict(xt)
            timing[name] = (fitted - start, (time.perf_counter() - fitted) * 1000 / len(test))
        predictions['hybrid'] = [ml if rule == 'Other' else rule for rule, ml in
                                 zip(predictions['rules'], predictions['word_tfidf_lr'])]
        timing['hybrid'] = (None, None)
        for name, pred in predictions.items():
            p, r, f, support = precision_recall_fscore_support(yt, pred, labels=labels, zero_division=0)
            correct = sum(a == b for a, b in zip(yt, pred))
            score = dict(seed=seed, model=name, train_rows=len(train), test_rows=len(test), correct=correct,
                         accuracy=accuracy_score(yt, pred), macro_precision=p.mean(), macro_recall=r.mean(),
                         macro_f1=f.mean(), training_seconds=timing[name][0], batch_ms_per_row=timing[name][1],
                         other_predictions=sum(v == 'Other' for v in pred))
            variation.append(score)
            if seed != 42:
                continue
            summary.append(score)
            per_class.extend(dict(model=name, category=l, precision=p[i], recall=r[i], f1=f[i], support=support[i])
                             for i, l in enumerate(labels))
            write_csv(out / 'confusion_matrices' / f'{name}.csv',
                [dict(actual=l, **dict(zip(labels, row))) for l, row in zip(labels, confusion_matrix(yt, pred, labels=labels))])
            matrix.append(dict(model=name, features={
                'rules': 'production regex', 'naive_bayes': 'word counts', 'logistic': 'word counts',
                'linear_svm': 'word TF-IDF 1-2', 'word_tfidf_lr': 'word TF-IDF 1-2',
                'char_tfidf_lr': 'character TF-IDF 3-5', 'combined_tfidf_lr': 'word and character TF-IDF',
                'hybrid': 'rules then word TF-IDF LR for Other'}[name],
                validation='stratified authored phrase holdout', seed=seed))
    write_csv(out / 'model_comparison.csv', summary)
    write_csv(out / 'per_class_metrics.csv', per_class)
    write_csv(out / 'seed_variation.csv', variation)
    write_csv(out / 'experiment_matrix.csv', matrix)
    print(json.dumps(dict(rows=len(rows), groups=len(groups), models=len(summary),
        dataset_sha256=hashlib.sha256((out / 'synthetic_dataset.csv').read_bytes()).hexdigest())))


if __name__ == '__main__':
    main()
