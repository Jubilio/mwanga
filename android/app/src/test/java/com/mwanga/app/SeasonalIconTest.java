package com.mwanga.app;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Calendar;
import java.util.GregorianCalendar;
import org.junit.Test;

public class SeasonalIconTest {

    private static Calendar day(int year, int month, int dayOfMonth) {
        return new GregorianCalendar(year, month, dayOfMonth, 12, 0);
    }

    @Test
    public void christmasIconFromFirstOfDecemberToFirstOfJanuary() {
        assertTrue(SeasonalIcon.isChristmasSeason(day(2026, Calendar.DECEMBER, 1)));
        assertTrue(SeasonalIcon.isChristmasSeason(day(2026, Calendar.DECEMBER, 25)));
        assertTrue(SeasonalIcon.isChristmasSeason(day(2026, Calendar.DECEMBER, 31)));
        assertTrue(SeasonalIcon.isChristmasSeason(day(2027, Calendar.JANUARY, 1)));
    }

    @Test
    public void normalIconTheRestOfTheYear() {
        assertFalse(SeasonalIcon.isChristmasSeason(day(2026, Calendar.NOVEMBER, 30)));
        assertFalse(SeasonalIcon.isChristmasSeason(day(2027, Calendar.JANUARY, 2)));
        assertFalse(SeasonalIcon.isChristmasSeason(day(2027, Calendar.JULY, 15)));
    }
}
