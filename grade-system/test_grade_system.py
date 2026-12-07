import tempfile
import unittest
from pathlib import Path

from grade_system import GradeBook, create_sample_gradebook, grade_for_average


class GradeScaleTest(unittest.TestCase):
    def test_grade_for_average_boundaries(self):
        cases = [
            (100, "A+"), (95, "A+"), (94.9, "A0"), (90, "A0"), (85, "A-"),
            (80, "B+"), (75, "B0"), (70, "B-"), (65, "C+"), (60, "C0"),
            (55, "C-"), (50, "D+"), (45, "D0"), (40, "D-"), (39.9, "F"), (0, "F"),
        ]
        for average, expected in cases:
            with self.subTest(average=average):
                self.assertEqual(grade_for_average(average), expected)


class GradeBookTest(unittest.TestCase):
    def test_add_student_and_subject_scores_calculates_total_average_grade(self):
        book = GradeBook()
        book.add_student("2026009", "테스트")
        book.set_subject_score("2026009", "수학", 80, 90, 100)
        book.set_subject_score("2026009", "영어", 70, 80, 90)

        summary = book.student_summary("2026009")
        self.assertEqual(summary["total"], 510)
        self.assertAlmostEqual(summary["average"], 85.0)
        self.assertEqual(summary["grade"], "A-")
        self.assertEqual(summary["subjects"]["수학"]["total"], 270)
        self.assertEqual(summary["subjects"]["수학"]["grade"], "A0")

    def test_update_and_delete_student_and_subject_score(self):
        book = GradeBook()
        book.add_student("2026009", "테스트")
        book.set_subject_score("2026009", "수학", 80, 90, 100)
        book.set_subject_score("2026009", "수학", 90, 90, 90)  # 수정
        self.assertEqual(book.student_summary("2026009")["total"], 270)

        book.update_student("2026009", name="수정됨")
        self.assertEqual(book.get_student("2026009")["name"], "수정됨")

        book.delete_subject_score("2026009", "수학")
        self.assertEqual(book.student_summary("2026009")["subject_count"], 0)
        self.assertIsNone(book.student_summary("2026009")["average"])

        book.delete_student("2026009")
        self.assertEqual(book.list_students(), [])

    def test_invalid_scores_and_duplicate_student_are_rejected(self):
        book = GradeBook()
        book.add_student("2026009", "테스트")
        with self.assertRaises(ValueError):
            book.add_student("2026009", "중복")
        with self.assertRaises(ValueError):
            book.set_subject_score("2026009", "수학", -1, 90, 90)
        with self.assertRaises(ValueError):
            book.set_subject_score("2026009", "수학", 90, 101, 90)
        with self.assertRaises(KeyError):
            book.set_subject_score("없음", "수학", 90, 90, 90)

    def test_ranking_and_statistics(self):
        book = create_sample_gradebook()
        ranked = book.ranked_students()
        self.assertEqual(len(ranked), 5)
        self.assertEqual(ranked[0]["rank"], 1)
        self.assertEqual(ranked[0]["name"], "이서연")
        # 평균 내림차순 정렬
        averages = [row["average"] for row in ranked]
        self.assertEqual(averages, sorted(averages, reverse=True))

        stats = book.statistics()
        self.assertEqual(stats["student_count"], 5)
        self.assertEqual(stats["highest"]["name"], "이서연")
        self.assertIn("수학", stats["subject_averages"])
        self.assertEqual(sum(stats["grade_distribution"].values()), 5)
        self.assertIsNotNone(stats["class_average"])
        self.assertIsNotNone(stats["median_average"])

    def test_save_and_load_round_trip(self):
        book = create_sample_gradebook()
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "grades.json"
            book.save_to(path)
            loaded = GradeBook.load_from(path)
        self.assertEqual(len(loaded.list_students()), 5)
        self.assertEqual(loaded.get_student("2026002")["name"], "이서연")


if __name__ == "__main__":
    unittest.main()
