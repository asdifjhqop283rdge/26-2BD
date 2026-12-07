#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
학생 성적 관리 시스템 (Grade Tracking System) - 콘솔 버전

학생별 과목 점수(중간고사/기말고사/과제) 입력·수정·삭제,
총점·평균·학점(A+~F) 자동 계산, 전체 석차·통계 요약을 제공합니다.
데이터는 grades.json 파일에 저장됩니다 (처음 실행하면 샘플 데이터 5명이 자동 생성).

실행:
    python3 grade_system.py          # 대화형 메뉴
    python3 grade_system.py --demo   # 샘플 성적표 + 통계만 출력
    python3 grade_system.py --list   # 성적표만 출력
    python3 grade_system.py --stats  # 통계만 출력
"""

import argparse
import copy
import json
import statistics
import sys
from pathlib import Path

DEFAULT_SUBJECTS = ["국어", "영어", "수학", "과학", "사회"]
SCORE_FIELDS = ("midterm", "final", "assignment")  # 중간, 기말, 과제
SCORE_LABELS = {"midterm": "중간", "final": "기말", "assignment": "과제"}

# 학점 기준: 평균 >= 기준점
GRADE_THRESHOLDS = [
    (95, "A+"), (90, "A0"), (85, "A-"),
    (80, "B+"), (75, "B0"), (70, "B-"),
    (65, "C+"), (60, "C0"), (55, "C-"),
    (50, "D+"), (45, "D0"), (40, "D-"),
]

SAMPLE_STUDENTS = [
    {
        "student_id": "2026001", "name": "김민준",
        "scores": {
            "국어": {"midterm": 92, "final": 95, "assignment": 90},
            "영어": {"midterm": 88, "final": 90, "assignment": 95},
            "수학": {"midterm": 95, "final": 98, "assignment": 92},
            "과학": {"midterm": 90, "final": 92, "assignment": 88},
            "사회": {"midterm": 85, "final": 88, "assignment": 90},
        },
    },
    {
        "student_id": "2026002", "name": "이서연",
        "scores": {
            "국어": {"midterm": 98, "final": 96, "assignment": 100},
            "영어": {"midterm": 95, "final": 97, "assignment": 98},
            "수학": {"midterm": 92, "final": 94, "assignment": 96},
            "과학": {"midterm": 97, "final": 99, "assignment": 95},
            "사회": {"midterm": 94, "final": 93, "assignment": 97},
        },
    },
    {
        "student_id": "2026003", "name": "박지훈",
        "scores": {
            "국어": {"midterm": 75, "final": 80, "assignment": 78},
            "영어": {"midterm": 70, "final": 72, "assignment": 75},
            "수학": {"midterm": 60, "final": 65, "assignment": 62},
            "과학": {"midterm": 68, "final": 70, "assignment": 72},
            "사회": {"midterm": 74, "final": 76, "assignment": 73},
        },
    },
    {
        "student_id": "2026004", "name": "최하늘",
        "scores": {
            "국어": {"midterm": 85, "final": 88, "assignment": 90},
            "영어": {"midterm": 92, "final": 94, "assignment": 96},
            "수학": {"midterm": 88, "final": 85, "assignment": 90},
            "과학": {"midterm": 84, "final": 86, "assignment": 88},
            "사회": {"midterm": 90, "final": 92, "assignment": 94},
        },
    },
    {
        "student_id": "2026005", "name": "정우진",
        "scores": {
            "국어": {"midterm": 55, "final": 58, "assignment": 60},
            "영어": {"midterm": 62, "final": 60, "assignment": 65},
            "수학": {"midterm": 48, "final": 52, "assignment": 50},
            "과학": {"midterm": 58, "final": 55, "assignment": 60},
            "사회": {"midterm": 65, "final": 63, "assignment": 68},
        },
    },
]


def grade_for_average(average):
    """평균(0~100)으로 학점(A+~F)을 반환한다."""
    if isinstance(average, bool) or not isinstance(average, (int, float)):
        raise ValueError("평균은 숫자여야 합니다.")
    if not 0 <= average <= 100:
        raise ValueError("평균은 0~100 사이여야 합니다.")
    for threshold, grade in GRADE_THRESHOLDS:
        if average >= threshold:
            return grade
    return "F"


def validate_score(value):
    """점수 하나를 검증하고 정수면 int로 정규화해 반환한다 (범위 0~100)."""
    if isinstance(value, bool):
        raise ValueError("점수는 숫자여야 합니다.")
    try:
        number = float(value)
    except (TypeError, ValueError):
        raise ValueError("점수는 숫자여야 합니다: {!r}".format(value))
    if not 0 <= number <= 100:
        raise ValueError("점수는 0~100 사이여야 합니다: {}".format(value))
    return int(number) if number.is_integer() else number


def _num(value):
    return int(value) if isinstance(value, float) and value.is_integer() else value


class GradeBook:
    """학생 목록과 과목 점수를 관리하는 클래스. CRUD + 계산 + 저장/로드 담당."""

    def __init__(self, students=None):
        self._students = {}  # student_id -> {"student_id", "name", "scores": {subject: {...}}}
        for student in students or []:
            self._add_raw(student)

    # ---------- 내부 ----------
    def _add_raw(self, student):
        student_id = str(student["student_id"]).strip()
        name = str(student["name"]).strip()
        if not student_id or not name:
            raise ValueError("학번과 이름은 비어 있을 수 없습니다.")
        if student_id in self._students:
            raise ValueError("이미 존재하는 학번입니다: {}".format(student_id))
        scores = {}
        for subject, score in (student.get("scores") or {}).items():
            scores[str(subject).strip()] = {
                field: validate_score(score[field]) for field in SCORE_FIELDS
            }
        self._students[student_id] = {
            "student_id": student_id, "name": name, "scores": scores,
        }

    def _require(self, student_id):
        student_id = str(student_id).strip()
        if student_id not in self._students:
            raise KeyError("해당 학번의 학생이 없습니다: {}".format(student_id))
        return self._students[student_id]

    # ---------- 학생 CRUD ----------
    def add_student(self, student_id, name):
        self._add_raw({"student_id": student_id, "name": name, "scores": {}})

    def update_student(self, student_id, name=None, new_student_id=None):
        student = self._require(student_id)
        if name is not None:
            name = str(name).strip()
            if not name:
                raise ValueError("이름은 비어 있을 수 없습니다.")
            student["name"] = name
        if new_student_id is not None:
            new_student_id = str(new_student_id).strip()
            if not new_student_id:
                raise ValueError("학번은 비어 있을 수 없습니다.")
            if new_student_id != student["student_id"] and new_student_id in self._students:
                raise ValueError("이미 존재하는 학번입니다: {}".format(new_student_id))
            old_id = student["student_id"]
            student["student_id"] = new_student_id
            self._students[new_student_id] = self._students.pop(old_id)

    def delete_student(self, student_id):
        student = self._require(student_id)
        del self._students[student["student_id"]]

    def get_student(self, student_id):
        return copy.deepcopy(self._require(student_id))

    def list_students(self):
        return [copy.deepcopy(self._students[sid]) for sid in sorted(self._students)]

    # ---------- 과목 점수 CRUD ----------
    def set_subject_score(self, student_id, subject, midterm, final, assignment):
        """과목 점수 입력/수정 (이미 있으면 덮어씀)."""
        student = self._require(student_id)
        subject = str(subject).strip()
        if not subject:
            raise ValueError("과목명은 비어 있을 수 없습니다.")
        student["scores"][subject] = {
            "midterm": validate_score(midterm),
            "final": validate_score(final),
            "assignment": validate_score(assignment),
        }

    def delete_subject_score(self, student_id, subject):
        student = self._require(student_id)
        subject = str(subject).strip()
        if subject not in student["scores"]:
            raise KeyError("해당 과목 점수가 없습니다: {}".format(subject))
        del student["scores"][subject]

    # ---------- 계산 ----------
    @staticmethod
    def subject_summary(scores):
        total = sum(validate_score(scores[field]) for field in SCORE_FIELDS)
        average = total / len(SCORE_FIELDS)
        return {
            "midterm": _num(scores["midterm"]), "final": _num(scores["final"]),
            "assignment": _num(scores["assignment"]),
            "total": _num(total), "average": average,
            "grade": grade_for_average(average),
        }

    def student_summary(self, student_id):
        student = self._require(student_id)
        subjects = {
            subject: self.subject_summary(scores)
            for subject, scores in student["scores"].items()
        }
        if subjects:
            total = sum(s["total"] for s in subjects.values())
            average = total / (len(subjects) * len(SCORE_FIELDS))
            grade = grade_for_average(average)
        else:
            total, average, grade = 0, None, None
        return {
            "student_id": student["student_id"], "name": student["name"],
            "subject_count": len(subjects), "subjects": subjects,
            "total": _num(total), "average": average, "grade": grade,
        }

    def ranked_students(self):
        """평균 내림차순 + 동률 시 공동 석차(1, 2, 2, 4 방식). 점수 없는 학생은 뒤에 석차 None."""
        summaries = [self.student_summary(s["student_id"]) for s in self.list_students()]
        scored = sorted(
            (s for s in summaries if s["average"] is not None),
            key=lambda s: (-s["average"], s["name"], s["student_id"]),
        )
        unscored = [s for s in summaries if s["average"] is None]
        ranked = []
        previous_average, previous_rank = None, 0
        for index, summary in enumerate(scored, start=1):
            if previous_average is None or summary["average"] != previous_average:
                previous_rank = index
                previous_average = summary["average"]
            ranked.append(dict(summary, rank=previous_rank))
        for summary in sorted(unscored, key=lambda s: (s["name"], s["student_id"])):
            ranked.append(dict(summary, rank=None))
        return ranked

    def statistics(self):
        ranked = self.ranked_students()
        scored = [s for s in ranked if s["average"] is not None]
        averages = [s["average"] for s in scored]

        grade_distribution = {}
        for summary in scored:
            grade_distribution[summary["grade"]] = grade_distribution.get(summary["grade"], 0) + 1

        # 과목별 평균 (해당 과목을 가진 학생들의 과목 평균의 평균)
        subject_values = {}
        for summary in scored:
            for subject, detail in summary["subjects"].items():
                subject_values.setdefault(subject, []).append(detail["average"])
        subject_averages = {
            subject: sum(values) / len(values)
            for subject, values in sorted(subject_values.items())
        }

        pass_count = sum(1 for a in averages if a >= 60)
        return {
            "student_count": len(ranked),
            "scored_student_count": len(scored),
            "subject_count": sum(s["subject_count"] for s in ranked),
            "class_average": (sum(averages) / len(averages)) if averages else None,
            "median_average": statistics.median(averages) if averages else None,
            "highest": scored[0] if scored else None,
            "lowest": scored[-1] if scored else None,
            "grade_distribution": grade_distribution,
            "subject_averages": subject_averages,
            "pass_count": pass_count,
            "pass_rate": (pass_count / len(averages) * 100) if averages else None,
        }

    # ---------- 저장/로드 ----------
    def to_dict(self):
        return {"students": self.list_students()}

    @classmethod
    def from_dict(cls, data):
        students = data["students"] if isinstance(data, dict) else data
        return cls(students)

    def save_to(self, path):
        path = Path(path)
        tmp_path = path.with_suffix(path.suffix + ".tmp")
        tmp_path.write_text(
            json.dumps(self.to_dict(), ensure_ascii=False, indent=2), encoding="utf-8"
        )
        tmp_path.replace(path)

    @classmethod
    def load_from(cls, path):
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        return cls.from_dict(data)


def create_sample_gradebook():
    return GradeBook(copy.deepcopy(SAMPLE_STUDENTS))


def load_or_create(data_path):
    """데이터 파일이 있으면 로드, 없으면 샘플 데이터로 만들어 저장 후 반환."""
    if Path(data_path).exists():
        return GradeBook.load_from(data_path)
    book = create_sample_gradebook()
    book.save_to(data_path)
    print("(처음 실행이라 샘플 데이터 5명을 생성했습니다: {})".format(data_path))
    return book


# ---------- 출력 ----------
def _fmt_score(value):
    return str(_num(value))


def _fmt_avg(average):
    return "-" if average is None else "{:.2f}".format(average)


def print_grade_table(book):
    ranked = book.ranked_students()
    print("\n=== 학생 성적표 (석차순) ===")
    if not ranked:
        print("등록된 학생이 없습니다. 메뉴에서 학생을 추가하세요.")
        return
    print("{:<5} {:<10} {:<10} {:>6} {:>9} {:>8} {:>6}".format(
        "석차", "학번", "이름", "과목수", "총점", "평균", "학점"))
    print("-" * 52)
    for summary in ranked:
        print("{:<5} {:<10} {:<10} {:>6} {:>9} {:>8} {:>6}".format(
            summary["rank"] if summary["rank"] is not None else "-",
            summary["student_id"], summary["name"], summary["subject_count"],
            _fmt_score(summary["total"]), _fmt_avg(summary["average"]),
            summary["grade"] or "-",
        ))
        for subject in sorted(summary["subjects"]):
            s = summary["subjects"][subject]
            print("        - {:<8} 중간 {:>5} 기말 {:>5} 과제 {:>5} | 총점 {:>6} 평균 {:>6} 학점 {}".format(
                subject, _fmt_score(s["midterm"]), _fmt_score(s["final"]),
                _fmt_score(s["assignment"]), _fmt_score(s["total"]),
                _fmt_avg(s["average"]), s["grade"]))


def print_statistics(book):
    stats = book.statistics()
    print("\n=== 전체 통계 요약 ===")
    if stats["student_count"] == 0:
        print("등록된 학생이 없습니다.")
        return
    print("학생 수: {}명 (점수 있는 학생 {}명, 등록 과목 점수 {}건)".format(
        stats["student_count"], stats["scored_student_count"], stats["subject_count"]))
    if stats["class_average"] is None:
        print("아직 입력된 점수가 없습니다.")
        return
    print("전체 평균: {:.2f}점".format(stats["class_average"]))
    print("평균의 중앙값: {:.2f}점".format(stats["median_average"]))
    print("최고점: {} ({}, 평균 {:.2f}점, {})".format(
        stats["highest"]["name"], stats["highest"]["student_id"],
        stats["highest"]["average"], stats["highest"]["grade"]))
    print("최저점: {} ({}, 평균 {:.2f}점, {})".format(
        stats["lowest"]["name"], stats["lowest"]["student_id"],
        stats["lowest"]["average"], stats["lowest"]["grade"]))
    print("합격(평균 60 이상): {}명 ({:.1f}%)".format(stats["pass_count"], stats["pass_rate"]))
    print("학점 분포: " + ", ".join(
        "{} {}".format(grade, stats["grade_distribution"][grade])
        for grade in ["A+", "A0", "A-", "B+", "B0", "B-", "C+", "C0", "C-", "D+", "D0", "D-", "F"]
        if grade in stats["grade_distribution"]))
    print("과목별 평균:")
    for subject, average in stats["subject_averages"].items():
        print("  - {:<8} {:.2f}점 ({})".format(subject, average, grade_for_average(average)))


# ---------- 대화형 메뉴 ----------
def _ask(prompt):
    return input(prompt).strip()


def _ask_score(label, current=None):
    suffix = " (현재 {}, Enter=유지)".format(_fmt_score(current)) if current is not None else ""
    while True:
        raw = _ask("{} 점수{}: ".format(label, suffix))
        if raw == "" and current is not None:
            return current
        try:
            return validate_score(raw)
        except ValueError as error:
            print("  오류: {} 다시 입력하세요.".format(error))


def _ask_student_id(book):
    print_grade_table(book)
    return _ask("학번을 입력하세요 (취소=Enter): ")


def run_interactive(book, data_path):
    while True:
        print("\n--- 학생 성적 관리 시스템 ---")
        print("1. 성적표 보기        2. 학생 추가        3. 학생 정보 수정")
        print("4. 학생 삭제          5. 과목 점수 입력/수정  6. 과목 점수 삭제")
        print("7. 통계 요약          8. 샘플 데이터 초기화  0. 종료")
        try:
            choice = _ask("메뉴 선택: ")
            if choice == "0":
                print("종료합니다.")
                break
            elif choice == "1":
                print_grade_table(book)
            elif choice == "2":
                student_id = _ask("학번: ")
                name = _ask("이름: ")
                book.add_student(student_id, name)
                book.save_to(data_path)
                print("추가 완료: {} {}".format(student_id, name))
            elif choice == "3":
                student_id = _ask_student_id(book)
                if not student_id:
                    continue
                current = book.get_student(student_id)
                new_name = _ask("새 이름 (현재 {}, Enter=유지): ".format(current["name"]))
                new_id = _ask("새 학번 (현재 {}, Enter=유지): ".format(current["student_id"]))
                book.update_student(
                    student_id,
                    name=new_name or None,
                    new_student_id=new_id or None,
                )
                book.save_to(data_path)
                print("수정 완료")
                print_grade_table(book)
            elif choice == "4":
                student_id = _ask_student_id(book)
                if not student_id:
                    continue
                student = book.get_student(student_id)
                if _ask("{} {} 학생을 삭제할까요? (y/N): ".format(student["student_id"], student["name"])).lower() == "y":
                    book.delete_student(student_id)
                    book.save_to(data_path)
                    print("삭제 완료")
                else:
                    print("취소했습니다.")
            elif choice == "5":
                student_id = _ask_student_id(book)
                if not student_id:
                    continue
                student = book.get_student(student_id)
                subject = _ask("과목명 (예: {}, 현재 과목: {}): ".format(
                    ", ".join(DEFAULT_SUBJECTS), ", ".join(sorted(student["scores"])) or "없음"))
                current = student["scores"].get(subject, {})
                midterm = _ask_score("중간", current.get("midterm"))
                final = _ask_score("기말", current.get("final"))
                assignment = _ask_score("과제", current.get("assignment"))
                book.set_subject_score(student_id, subject, midterm, final, assignment)
                book.save_to(data_path)
                summary = book.student_summary(student_id)
                print("저장 완료 - {} 평균 {:.2f}점 ({})".format(
                    subject, summary["subjects"][subject]["average"],
                    summary["subjects"][subject]["grade"]))
            elif choice == "6":
                student_id = _ask_student_id(book)
                if not student_id:
                    continue
                student = book.get_student(student_id)
                subject = _ask("삭제할 과목명 (현재 과목: {}): ".format(
                    ", ".join(sorted(student["scores"])) or "없음"))
                book.delete_subject_score(student_id, subject)
                book.save_to(data_path)
                print("삭제 완료: {}".format(subject))
            elif choice == "7":
                print_statistics(book)
            elif choice == "8":
                if _ask("샘플 데이터 5명으로 초기화할까요? 기존 데이터는 덮어씁니다 (y/N): ").lower() == "y":
                    book = create_sample_gradebook()
                    book.save_to(data_path)
                    print("샘플 데이터로 초기화 완료")
                    print_grade_table(book)
                else:
                    print("취소했습니다.")
            else:
                print("1~8 또는 0을 입력하세요.")
        except (ValueError, KeyError) as error:
            print("오류: {}".format(error.args[0] if error.args else error))
        except EOFError:
            print("\n종료합니다.")
            break


def main(argv=None):
    parser = argparse.ArgumentParser(description="학생 성적 관리 시스템")
    parser.add_argument("--data-file", default=str(Path(__file__).resolve().parent / "grades.json"),
                        help="데이터 파일 경로 (기본값: 스크립트 폴더의 grades.json)")
    parser.add_argument("--demo", action="store_true", help="성적표와 통계를 출력하고 종료")
    parser.add_argument("--list", action="store_true", help="성적표만 출력하고 종료")
    parser.add_argument("--stats", action="store_true", help="통계 요약만 출력하고 종료")
    parser.add_argument("--reset-samples", action="store_true",
                        help="데이터를 샘플 5명으로 초기화하고 성적표 출력")
    args = parser.parse_args(argv)

    if args.reset_samples:
        book = create_sample_gradebook()
        book.save_to(args.data_file)
        print_grade_table(book)
        print_statistics(book)
        return 0

    book = load_or_create(args.data_file)
    if args.demo:
        print_grade_table(book)
        print_statistics(book)
    elif args.list:
        print_grade_table(book)
    elif args.stats:
        print_statistics(book)
    else:
        run_interactive(book, args.data_file)
    return 0


if __name__ == "__main__":
    sys.exit(main())
