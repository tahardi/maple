(input | .vulnerabilities // error("reading audit report: \(.error.summary // "no vulnerabilities field")"))
| [.[].via[] | objects | select(.severity == "high" or .severity == "critical")]
| unique_by(.url)
| map(select((.url | split("/") | last) as $id | $ignore | split("\n") | any(. == $id) | not))
| .[]
| "\(.severity) \(.url) \(.title)"
