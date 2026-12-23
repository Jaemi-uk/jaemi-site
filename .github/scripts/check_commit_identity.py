#!/usr/bin/env python3
"""Fail when a commit's author or committer carries the owner's personal name or Gmail address.

Jaemi, 23 Dec 2026: the public code uses the company name only. This checks commit metadata
(names and emails), not page text: the founder name "Jaemi N." and the personal birthday and
Christmas cards signed by their sender are kept on purpose.
Usage: check_commit_identity.py <base> <head>
"""
import re, subprocess, sys

BLOCKED = re.compile(r'kenny\s*ng|kenny\.?kc@gmail\.com|^kenny$', re.I)


def main(base, head):
    out = subprocess.run(['git', 'log', '--format=%H%x09%an%x09%ae%x09%cn%x09%ce', '%s..%s' % (base, head)],
                         check=True, capture_output=True, text=True).stdout
    bad = []
    for line in out.splitlines():
        sha, *ids = line.split('\t')
        if any(BLOCKED.search(x.strip()) for x in ids):
            bad.append(sha[:9])
    if bad:
        print('Commits carry the personal name or Gmail address (use "Claude <noreply@anthropic.com>" or the company name, '
              'and do not merge with the GitHub button while the account email is public): ' + ', '.join(bad))
        return 1
    print('COMMIT IDENTITY OK: %d commits checked' % len(out.splitlines()))
    return 0


if __name__ == '__main__':
    sys.exit(main(*sys.argv[1:3]))
