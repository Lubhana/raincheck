"""Trains Raincheck's loan approval model. Run: python train.py loan_data.csv
Data: the public 614-row "loan prediction" practice set, as used in github.com/Riteshchohan/-AI-Credit-Scoring-System.
Only money and repayment facts are used. Gender, marital status, dependents, education and area are left out on purpose.
Every input is a ratio or a yes/no, so the model doesn't depend on the currency or year of the data."""
import json, sys
import numpy as np, pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import RepeatedStratifiedKFold, cross_val_predict, cross_val_score, StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import roc_auc_score, balanced_accuracy_score, brier_score_loss

d = pd.read_csv(sys.argv[1]); d = d.dropna(subset=['Credit_History', 'LoanAmount', 'Loan_Amount_Term'])
income = d.ApplicantIncome + d.CoapplicantIncome; loan = d.LoanAmount * 1000; n = d.Loan_Amount_Term; r = .09 / 12
emi = loan * r / (1 - (1 + r) ** -n)
X = pd.DataFrame({'clean': d.Credit_History, 'burden': np.clip(emi / income, 0, 1), 'co': (d.CoapplicantIncome > 0).astype(int)}); y = (d.Loan_Status == 'Y').astype(int)
m = make_pipeline(StandardScaler(), LogisticRegression(C=1)); cv = RepeatedStratifiedKFold(n_splits=5, n_repeats=20, random_state=1)
acc, auc = cross_val_score(m, X, y, cv=cv).mean(), cross_val_score(m, X, y, cv=cv, scoring='roc_auc').mean()
p = cross_val_predict(m, X, y, cv=StratifiedKFold(5, shuffle=True, random_state=1), method='predict_proba')[:, 1]
m.fit(X, y); s, l = m[0], m[1]; w = l.coef_[0] / s.scale_; b = float(l.intercept_[0] - (l.coef_[0] * s.mean_ / s.scale_).sum())
out = {'w': dict(zip(X.columns, w.round(4).tolist())), 'b': round(b, 4), 'rows': len(y), 'accuracy': round(acc, 3), 'auc': round(auc, 3), 'baseline': round(max(y.mean(), 1 - y.mean()), 3), 'balanced': round(balanced_accuracy_score(y, p > .5), 3), 'brier': round(brier_score_loss(y, p), 3)}
json.dump(out, open('model.json', 'w'), indent=1); print(out); print(X.describe().round(3))
