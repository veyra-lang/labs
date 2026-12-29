"""Use a separate training corpus with the frozen v1 model architecture.

Select the training provider before importing the MLX trainers. This keeps
the v1 training files and scores reproducible. Evaluation always reads the
vocabulary stored in a checkpoint. Only training imports this provider.
"""
import runpy
import sys
import questions
from curriculum import mixed, vocabulary

def main():
    if len(sys.argv)<2 or sys.argv[1] not in ('train','pack','adapt'):
        raise SystemExit('Choose train, pack or adapt, followed by its usual arguments.')
    task=sys.argv.pop(1)
    questions.generate=mixed
    questions.vocabulary=vocabulary
    runpy.run_module(task,run_name='__main__')

if __name__=='__main__':main()
